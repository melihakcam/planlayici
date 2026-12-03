import { addDays, all, get, nowIso, run, runAs, uid, ymd } from "./db";
import { createEvent, deleteEvent, listEvents } from "./events";
import { adjustEstimate } from "./engine/calibration";
import { buildProposal, type MissedBlock, type ReplanProposal } from "./engine/replan";
import { ceilStep, clipToHourWindows, inHourWindows, MIN, planningWindows, skeletonBusy, STEP, subtractBusy, type Slot } from "./engine/window";
import { listCourses } from "./courses";
import { dayStatesBetween } from "./gun";
import { getInsight } from "./insight";
import { dayWindow, getSettings } from "./settings";
import { MY_DAYS, withDays } from "./tasks";
import { ASSIGNED_TO_ME, VISIBLE } from "./visibility";
import { PRIORITY_GOOGLE_COLOR, TIME_PREFS, type Task } from "./types";

export type { Slot };

/**
 * Planlama pencereleri içindeki boş zaman aralıkları (fromMs'ten itibaren `days` gün).
 * Pencere: "Güne başla" basılmışsa uyanma anından, değilse ayarlardaki çalışma saatlerinden.
 * Dolu sayılanlar: takvim etkinlikleri, dönem içindeki dersler ve haftalık iş/mesai bloğu.
 */
export async function freeSlots(fromMs: number, days: number): Promise<Slot[]> {
  const s = await getSettings();
  const until = addDays(new Date(fromMs), Math.max(1, days) + 1).getTime();
  const [states, courses] = await Promise.all([dayStatesBetween(fromMs, until), listCourses()]);
  const windows = planningWindows({
    fromMs: ceilStep(fromMs),
    days,
    fallback: (wd) => dayWindow(s, wd),
    dayStates: states,
    wakeHours: s.wakeHours,
  });
  if (!windows.length) return [];
  const events = (await listEvents(fromMs, until))
    .filter((e) => !e.all_day)
    .map((e) => ({ start: e.start_ms, end: e.end_ms }));
  const skeleton = skeletonBusy({
    fromMs,
    toMs: until,
    courses,
    semesterStart: s.semesterStart,
    semesterEnd: s.semesterEnd,
    skipRanges: (s.examWeeks ?? []).filter((x) => x.skipClasses && x.start && x.end).map((x) => ({ start: x.start, end: x.end })),
    job: s.jobBlock,
  });
  return subtractBusy(windows, [...events, ...skeleton], s.bufferMin * MIN);
}

/**
 * Belirli bir kullanıcının boş saatleri (kendi ayarları ve yalnızca kendi etkinlikleri dikkate alınır).
 */
export const freeSlotsOf = (userId: string, fromMs: number, days: number) => runAs(userId, () => freeSlots(fromMs, days));

/** İki aralık listesinin kesişimi (ikisi de sıralı, kendi içinde çakışmasız). */
export function intersectSlots(a: Slot[], b: Slot[], minMs = STEP): Slot[] {
  const out: Slot[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const start = Math.max(a[i].start, b[j].start);
    const end = Math.min(a[i].end, b[j].end);
    if (end - start >= minMs) out.push({ start, end });
    if (a[i].end < b[j].end) i++;
    else j++;
  }
  return out;
}

/** Otomatik planlanan blokların açıklamasındaki iz; bitiş bildirimi yalnızca bunlar için gönderilir. */
export const AUTO_NOTE = "Planlayıcı tarafından otomatik planlandı.";

export type PlannedBlock = { taskId: string; title: string; start: string; end: string; late: boolean; part?: string };
export type PlanResult = {
  planned: PlannedBlock[];
  /** Tamamen ya da kısmen yerleşemeyen işler; kalan dakikalarıyla */
  unplanned: { taskId: string; title: string; minutesLeft: number }[];
};

export type PlanOptions = {
  /** Gelecekteki otomatik blokları silip yeniden dağıt */
  replan?: boolean;
  /** Yalnızca bu görevleri planla */
  taskIds?: string[];
  /** Kaç gün ileriye planlanacak (varsayılan: ayarlardaki planDays) */
  days?: number;
  /** Planlamaya başlanacak an (varsayılan: şimdi); yarına taşı gibi işlemlerde ileri bir an verilir */
  fromMs?: number;
  /** Takvime yazmadan yalnızca nereye yerleşeceğini hesapla (öneri için) */
  dryRun?: boolean;
};

/**
 * Akıllı planlama v2 (Motion / Sunsama esinli):
 *  - Görevler: günün en önemli işleri → bugüne seçilenler → son tarih → öncelik sırasıyla yerleşir.
 *  - Parçalama: chunk_min dolu bir iş, o uzunlukta bloklara bölünür ve mümkünse farklı günlere dağıtılır.
 *  - Günlük sınır: bir güne konan görev bloklarının toplamı dailyMaxMinutes'ı aşmaz.
 *  - Zaman tercihi: sabah / öğleden sonra / akşam penceresi önce denenir, olmazsa herhangi bir saat.
 *  - Son tarih: önce son tarihten önceki boşluklar; hiç yoksa sonrası ("geç" olarak işaretlenir).
 */
export async function autoPlan(opts: PlanOptions = {}): Promise<PlanResult> {
  const s = await getSettings();
  const now = Date.now();
  const from = Math.max(now, opts.fromMs ?? 0);
  const today = ymd(new Date());
  const horizon = opts.days ?? s.planDays;
  const dry = Boolean(opts.dryRun);
  const insight = await getInsight();
  // Derin işler için en verimli saat pencereleri (veri azsa varsayılan eğri, uyanma saatine göre kayar)
  const best = insight.best;

  if (opts.replan && !dry) {
    const auto = await all<{ id: string }>(
      `SELECT e.id FROM events e JOIN tasks t ON t.id = e.task_id
       WHERE e.user_id = @me AND e.deleted = 0 AND e.start_ms > ? AND t.status = 'todo'`,
      [now],
    );
    for (const a of auto) await deleteEvent(a.id).catch(() => {});
  }

  let tasks = withDays(
    // scheduled: yalnızca bitmemiş bloklar; geçmişte kalan bloklar işin karşılığı sayılmaz (kayan iş yeniden planlanır).
    await all<Task & { scheduled: number; cat_area: string | null }>(
      `SELECT t.*, p.area AS cat_area,
         (SELECT (COALESCE(SUM(e.end_ms - e.start_ms), 0) / 60000)::int FROM events e WHERE e.task_id = t.id AND e.deleted = 0 AND e.user_id = @me AND e.end_ms > ?) AS scheduled,
         ${MY_DAYS}
       FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
       WHERE t.status = 'todo' AND ${VISIBLE} AND ${ASSIGNED_TO_ME}`,
      [now],
    ),
  );
  if (opts.taskIds?.length) tasks = tasks.filter((t) => opts.taskIds!.includes(t.id));
  // Alt görevi olan ana görevleri değil, alt görevleri planla.
  const parents = new Set(tasks.filter((t) => t.parent_id).map((t) => t.parent_id));
  // Süre, kategorideki geçmiş sapmaya göre düzeltilir (ör. tahminler genelde %30 az geliyorsa x1.3).
  const needMin = (t: Task & { cat_area?: string | null }) => adjustEstimate(t.duration_min, insight.multiplierFor(t.cat_area ?? "genel"));
  tasks = tasks.filter((t) => !parents.has(t.id) && needMin(t) - Number(t.scheduled) >= 5);
  const rank = (t: Task) => (t.top_date === today ? 0 : t.planned_date && t.planned_date <= today ? 1 : 2);
  tasks.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.due ?? "9999").localeCompare(b.due ?? "9999") ||
      a.priority - b.priority ||
      a.created_at.localeCompare(b.created_at),
  );

  const slots = await freeSlots(from, horizon);
  const result: PlanResult = { planned: [], unplanned: [] };
  const buffer = s.bufferMin * MIN;
  const dailyMax = (s.dailyMaxMinutes || 0) * MIN;

  // Her güne halihazırda konmuş görev blokları (günlük sınır için)
  const load = new Map<string, number>();
  const horizonEnd = addDays(new Date(from), horizon + 1).getTime();
  for (const e of await listEvents(from - 864e5, horizonEnd)) {
    if (!e.task_id || e.all_day) continue;
    const k = ymd(new Date(e.start_ms));
    load.set(k, (load.get(k) ?? 0) + (e.end_ms - e.start_ms));
  }

  /** Bir boşluğun, verilen gün içi pencereyle kesişimi */
  const clip = (sl: Slot, pref: Task["time_pref"]): Slot => {
    if (!pref) return sl;
    const day = new Date(sl.start);
    const w = TIME_PREFS[pref];
    const from = new Date(day).setHours(w.from, 0, 0, 0);
    const to = w.to >= 24 ? new Date(day).setHours(23, 59, 0, 0) : new Date(day).setHours(w.to, 0, 0, 0);
    return { start: ceilStep(Math.max(sl.start, from)), end: Math.min(sl.end, to) };
  };

  for (const t of tasks) {
    let remaining = (needMin(t) - Number(t.scheduled)) * MIN;
    const chunk = t.chunk_min ? t.chunk_min * MIN : remaining;
    const totalParts = Math.max(1, Math.ceil(remaining / chunk));
    const deadline = t.due ? addDays(new Date(`${t.due}T00:00:00`), 1).getTime() : Infinity;
    const usedDays = new Set<string>();
    let part = 0;
    let firstEventId: string | null = null;

    while (remaining >= 5 * MIN) {
      // Son parça çok kısa kalmasın: 15 dakikanın altındaysa öncekine eklenir.
      let len = Math.min(chunk, remaining);
      if (remaining - len > 0 && remaining - len < STEP) len = remaining;

      // Kısıtları sırayla gevşet: (enerji, gün dağıtımı, zaman tercihi, son tarih). Günlük sınır her zaman korunur.
      // Derin işler önce verimli saatlere, hafif işler verimli saatlerin dışındaki boşluklara denenir.
      type Pass = { spread: boolean; pref: boolean; beforeDue: boolean; eng: "best" | "avoid" | null };
      const base: Pass[] = [
        { spread: true, pref: true, beforeDue: true, eng: null },
        { spread: false, pref: true, beforeDue: true, eng: null },
        { spread: false, pref: false, beforeDue: true, eng: null },
        { spread: false, pref: false, beforeDue: false, eng: null },
      ];
      const eng = t.energy === "derin" ? "best" : t.energy === "hafif" ? "avoid" : null;
      const passes: Pass[] = eng ? [{ ...base[0], eng }, { ...base[1], eng }, ...base] : base;
      let found: { idx: number; win: Slot; late: boolean } | null = null;
      for (const p of passes) {
        for (let i = 0; i < slots.length; i++) {
          let win = clip(slots[i], p.pref ? t.time_pref : null);
          if (p.eng === "best") {
            const c = clipToHourWindows(win, best, len);
            if (!c) continue;
            win = c;
          } else if (p.eng === "avoid" && inHourWindows(win.start, best)) continue;
          if (win.end - win.start < len) continue;
          const k = ymd(new Date(win.start));
          if (p.spread && t.chunk_min && usedDays.has(k)) continue;
          if (p.beforeDue && win.start + len > deadline) continue;
          if (dailyMax && (load.get(k) ?? 0) + len > dailyMax) continue;
          found = { idx: i, win, late: win.start + len > deadline };
          break;
        }
        if (found) break;
      }
      if (!found) break;

      const start = found.win.start;
      const end = start + len;
      part++;
      const partLabel = totalParts > 1 ? `${part}/${totalParts}` : undefined;
      const ev = dry
        ? { id: "" }
        : await createEvent({
            title: partLabel ? `${t.title} (${partLabel})` : t.title,
            description: `${t.notes ? `${t.notes}\n\n` : ""}${AUTO_NOTE}`,
            start: new Date(start).toISOString(),
            end: new Date(end).toISOString(),
            colorId: PRIORITY_GOOGLE_COLOR[t.priority] ?? null,
            taskId: t.id,
            reminderMin: s.reminderMin,
          });
      firstEventId ??= ev.id || null;

      // Kullanılan kısmı boşluktan çıkar (pencere yüzünden ortadan kesildiyse iki parçaya böl)
      const sl = slots[found.idx];
      const pieces: Slot[] = [];
      if (start - buffer - sl.start >= STEP) pieces.push({ start: sl.start, end: start - buffer });
      const rest = ceilStep(end + buffer);
      if (sl.end - rest >= STEP) pieces.push({ start: rest, end: sl.end });
      slots.splice(found.idx, 1, ...pieces);

      const k = ymd(new Date(start));
      load.set(k, (load.get(k) ?? 0) + len);
      usedDays.add(k);
      remaining -= len;
      result.planned.push({
        taskId: t.id,
        title: t.title,
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
        late: found.late,
        part: partLabel,
      });
    }

    if (firstEventId && !dry) await run("UPDATE tasks SET event_id = ? WHERE id = ?", [firstEventId, t.id]);
    if (remaining >= 5 * MIN) result.unplanned.push({ taskId: t.id, title: t.title, minutesLeft: Math.round(remaining / MIN) });
  }
  return result;
}

/**
 * Kayan işler: son 7 günde bitiş saati geçmiş, yanıtlanmamış (ya da yarım/yapılmadı denmiş) bloğu olan
 * ve kalan süresi hâlâ takvimde karşılanmamış görevler. Tamamlanan bloklar kayma sayılmaz.
 */
export async function findSlipped(): Promise<{ missed: MissedBlock[]; taskIds: string[] }> {
  const now = Date.now();
  const rows = await all<{
    event_id: string;
    task_id: string;
    title: string;
    start_ms: number;
    end_ms: number;
    outcome: string | null;
    duration_min: number;
    cat: string;
    future: number;
  }>(
    `SELECT e.id AS event_id, t.id AS task_id, t.title, e.start_ms, e.end_ms, o.outcome, t.duration_min, COALESCE(p.area, 'genel') AS cat,
       (SELECT (COALESCE(SUM(f.end_ms - f.start_ms), 0) / 60000)::int FROM events f
         WHERE f.task_id = t.id AND f.user_id = @me AND f.deleted = 0 AND f.end_ms > ?) AS future
     FROM events e JOIN tasks t ON t.id = e.task_id LEFT JOIN projects p ON p.id = t.project_id
       LEFT JOIN block_outcomes o ON o.event_id = e.id AND o.user_id = @me
     WHERE e.user_id = @me AND e.deleted = 0 AND t.status = 'todo' AND e.end_ms < ? AND e.end_ms > ?
       AND (o.outcome IS NULL OR o.outcome IN ('skipped', 'partial'))
     ORDER BY e.start_ms`,
    [now, now, now - 7 * 864e5],
  );
  if (!rows.length) return { missed: [], taskIds: [] };
  const insight = await getInsight();
  const live = rows.filter((r) => adjustEstimate(r.duration_min, insight.multiplierFor(r.cat)) - Number(r.future) >= 5);
  return {
    missed: live.map((r) => ({
      eventId: r.event_id,
      taskId: r.task_id,
      title: r.title,
      startMs: Number(r.start_ms),
      endMs: Number(r.end_ms),
      hasOutcome: r.outcome !== null,
    })),
    taskIds: [...new Set(live.map((r) => r.task_id))],
  };
}

export type CatchUpProposal = ReplanProposal & { unplanned: PlanResult["unplanned"] };

/**
 * Gün kaydığında yeniden plan ÖNERİSİ: hiçbir şeyi değiştirmez; hangi işin nereye taşınacağını hesaplar.
 * Kullanıcı onaylarsa applyCatchUp çalışır.
 */
export async function catchUpProposal(): Promise<CatchUpProposal> {
  const { missed, taskIds } = await findSlipped();
  if (!missed.length) return { items: [], drops: [], moved: 0, unplanned: [] };
  const r = await autoPlan({ taskIds, dryRun: true });
  return { ...buildProposal(missed, r.planned, r.unplanned), unplanned: r.unplanned };
}

/**
 * Onaylanan öneriyi uygular: yanıtsız kalan bloklar "yapılmadı" olarak kaydedilir (erteleme sayacı artar),
 * takvimden kaldırılır ve işler boş saatlere yeniden yerleşir.
 */
export async function applyCatchUp(): Promise<PlanResult & { moved: number }> {
  const { missed, taskIds } = await findSlipped();
  if (!missed.length) return { planned: [], unplanned: [], moved: 0 };
  const open = missed.filter((m) => !m.hasOutcome);
  const bumped = new Set<string>();
  for (const m of open) {
    const t = await get<{ energy: string | null }>("SELECT energy FROM tasks t WHERE t.id = ? AND " + VISIBLE, [m.taskId]);
    await run(
      `INSERT INTO block_outcomes (id, user_id, event_id, task_id, planned_min, actual_min, estimate_min, outcome, energy, start_ms, created_at)
       VALUES (?, @me, ?, ?, ?, 0, 0, 'skipped', ?, ?, ?) ON CONFLICT (user_id, event_id) DO NOTHING`,
      [uid(), m.eventId, m.taskId, Math.max(5, Math.round((m.endMs - m.startMs) / MIN)), t?.energy ?? null, m.startMs, nowIso()],
    );
    if (!bumped.has(m.taskId)) {
      bumped.add(m.taskId);
      await run("UPDATE tasks SET postponed = postponed + 1 WHERE id = ?", [m.taskId]);
    }
    try {
      await deleteEvent(m.eventId);
    } catch {
      // Salt okunur takvimdeki bir blok taşınamaz; bağlantıyı koparıp yeniden planla.
      await run("UPDATE events SET task_id = NULL WHERE id = ?", [m.eventId]);
    }
  }
  const r = await autoPlan({ taskIds });
  return { ...r, moved: missed.length };
}
