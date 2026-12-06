import { addDays, all, get, me, nowIso, parseYmd, run, runAs, uid, ymd } from "./db";
import { createEvent, deleteEvent, listEvents } from "./events";
import { analysisRecords } from "./analiz";
import { estimateDeviation } from "./engine/analytics";
import { adjustEstimate } from "./engine/calibration";
import { formatMinutes } from "./engine/capacity";
import { scoreTask } from "./engine/rank";
import { earliestStart, isWorkTitle, nextChunk, sigmayanOneri } from "./engine/place";
import { buildProposal, isSmallChange, overrunBlocks, type MissedBlock, type ReplanProposal } from "./engine/replan";
import { emptySnapshot, replanLabel, snapshotChanged, type BlockSnap } from "./engine/undo";
import { saveUndo } from "./undo";
import { ceilStep, clipToHourWindows, dateKey, inHourWindows, MIN, planningWindows, STEP, subtractBusy, type Slot } from "./engine/window";
import { estimateSleep, type SleepPlan } from "./engine/daymodel";
import { derinErken, enerjiDerin, enerjiSiniri } from "./engine/enerji-gun";
import { geriyeDagit, oturumSureleri, turMu } from "./engine/geriye";
import { energyBetween } from "./enerji";
import { intersectSlots, ortakParca } from "./engine/ortak";
import { derinSaatler, gunSiniri } from "./engine/sablon";
import { sabitProgram } from "./program";
import { conflictingBlocks, templateDays } from "./sablonlar";
import { listUsers } from "./users";
import { dayStatesBetween, subjectiveDate } from "./gun";
import { getInsight } from "./insight";
import { listProjectStats } from "./projects";
import { dayWindow, getSettings } from "./settings";
import { bumpPostponed, MY_DAYS, withDays } from "./tasks";
import { ASSIGNED_TO_ME, VISIBLE } from "./visibility";
import { PRIORITY_GOOGLE_COLOR, TIME_PREFS, type Task } from "./types";

export type { Slot };

/**
 * Planlama pencereleri içindeki boş zaman aralıkları (fromMs'ten itibaren `days` gün).
 * Pencere: "Güne başla" basılmışsa uyanma anından, değilse ayarlardaki çalışma saatlerinden.
 * Dolu sayılanlar: takvim etkinlikleri, dönem içindeki dersler, iş/mesai ve tek seferlik vardiyalar.
 * Uyku penceresine iş konmaz; iş ve okul bloklarının çevresine ayarlardaki yol süresi eklenir.
 * Şablon uygulanmış günde sabit bloklar şablondan gelir; yağış beklenen çıkışa ek pay bırakılır.
 */
export async function freeSlots(fromMs: number, days: number, ignore: string[] = [], opts: { fine?: boolean } = {}): Promise<Slot[]> {
  const s = await getSettings();
  const until = addDays(new Date(fromMs), Math.max(1, days) + 1).getTime();
  const states = await dayStatesBetween(fromMs, until);
  const samples = [...states.entries()].map(([date, st]) => ({ date, startMs: st.startMs, endMs: st.endMs }));
  const plans = new Map<string, SleepPlan>();
  const first = new Date(fromMs);
  first.setHours(0, 0, 0, 0);
  for (let d = addDays(first, -1); d.getTime() <= until; d = addDays(d, 1)) {
    const date = dateKey(d);
    const wd = String(d.getDay());
    const override = s.twin
      ? {
          wake: typeof s.twin[`wake:${wd}`] === "string" ? String(s.twin[`wake:${wd}`]) : undefined,
          bed: typeof s.twin[`bed:${wd}`] === "string" ? String(s.twin[`bed:${wd}`]) : undefined,
        }
      : undefined;
    plans.set(date, estimateSleep({ date, samples, settings: s.sleep, todayState: states.get(date) ?? null, override }));
  }
  const windows = planningWindows({
    // fine: boşluk doldurucu için 5 dakikalık ızgara, tamponsuz, kısa aralıklar da sayılır
    fromMs: opts.fine ? Math.ceil(fromMs / (5 * MIN)) * 5 * MIN : ceilStep(fromMs),
    days,
    fallback: (wd) => dayWindow(s, wd),
    dayStates: states,
    wakeHours: s.wakeHours,
    sleep: (date) => plans.get(date) ?? null,
  });
  if (!windows.length) return [];
  // ignore: yeri yeniden belirlenecek bloklar dolu sayılmaz
  const events = (await listEvents(fromMs, until)).filter((e) => !ignore.includes(e.id));
  const { busy } = await sabitProgram(s, fromMs, until, events);
  return opts.fine ? subtractBusy(windows, busy, 0, 10 * MIN, 5 * MIN) : subtractBusy(windows, busy, s.bufferMin * MIN);
}

/**
 * Belirli bir kullanıcının boş saatleri (kendi ayarları ve yalnızca kendi etkinlikleri dikkate alınır).
 */
export const freeSlotsOf = (userId: string, fromMs: number, days: number) => runAs(userId, () => freeSlots(fromMs, days));

export { intersectSlots };

/** Diğer kullanıcının da boş olduğu aralıklar; tek hesap varsa boş. Yalnızca dolu/boş bilgisi kullanılır. */
async function ortakBosluklar(mine: Slot[], fromMs: number, days: number): Promise<Slot[]> {
  const others = (await listUsers()).filter((u) => u.id !== me());
  let common = others.length ? mine : [];
  for (const u of others) common = intersectSlots(common, await freeSlotsOf(u.id, fromMs, days));
  return common;
}

/** Otomatik planlanan blokların açıklamasındaki iz; bitiş bildirimi yalnızca bunlar için gönderilir. */
export const AUTO_NOTE = "Planlayıcı tarafından otomatik planlandı.";

export type PlannedBlock = { taskId: string; title: string; start: string; end: string; late: boolean; part?: string; reason?: string };
export type PlanResult = {
  planned: PlannedBlock[];
  /** Tamamen ya da kısmen yerleşemeyen işler; kalan dakikaları, nedeni ve önerilen gün */
  unplanned: { taskId: string; title: string; minutesLeft: number; reason: string; suggestedDate?: string; /** Son tarihe yetişmiyor */ risk?: boolean }[];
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
  /**
   * Bitiş saati geçmiş ama yanıtlanmamış (yapılmış olabilecek) blokları işin karşılığı say. Varsayılan: evet.
   * Yeniden plan önerisi bu blokları zaten kayan iş olarak ele aldığından kapatır.
   */
  countUnansweredPast?: boolean;
  /** "En önemli / bugüne ayrılmış" sıralamasında bugün yerine kullanılacak tarih (ör. yarının planı için yarın) */
  rankDate?: string;
  /** Yeri yeniden belirlenecek bloklar: ne dolu zaman ne de işin karşılığı sayılır */
  ignoreEventIds?: string[];
};

/** Planlayıcının yerleştirdiği görev bloğunu takvime yazar. */
async function createPlannedBlock(t: { id: string; title: string; notes: string; priority: number }, startMs: number, endMs: number, partLabel: string | undefined, reminderMin: number, reason?: string) {
  const lines = [t.notes, reason ? `Neden: ${reason}` : "", AUTO_NOTE].filter(Boolean);
  return createEvent({
    title: partLabel ? `${t.title} (${partLabel})` : t.title,
    description: lines.join("\n\n"),
    start: new Date(startMs).toISOString(),
    end: new Date(endMs).toISOString(),
    colorId: PRIORITY_GOOGLE_COLOR[t.priority] ?? null,
    taskId: t.id,
    reminderMin,
    auto: true,
  });
}

/** Görevin ana blok bağlantısını yazar: yalnızca kendi görevinde ya da ortak projedeki görevde. */
export async function linkEvent(taskId: string, eventId: string) {
  await run("UPDATE tasks SET event_id = ? WHERE id = ? AND (user_id = @me OR project_id IN (SELECT id FROM projects WHERE shared = 1))", [eventId, taskId]);
}

/**
 * Önerilen blokları takvime yazar (planlayıcının kendi bloğu olarak işaretlenir). Görev görünür, bitmemiş ve
 * kullanıcının planına girmiyorsa o blok atlanır. Dönen id'ler geri alma görüntüsü içindir.
 */
export async function placeBlocks(creates: { taskId: string; start: number; end: number; part?: string; reason?: string }[], reminderMin: number) {
  const ids: string[] = [];
  const planned: PlannedBlock[] = [];
  const first = new Map<string, string>();
  for (const c of creates) {
    const t = await get<{ id: string; title: string; notes: string; priority: number }>(
      `SELECT t.id, t.title, t.notes, t.priority FROM tasks t WHERE t.id = ? AND t.status = 'todo' AND ${VISIBLE} AND ${ASSIGNED_TO_ME}`,
      [c.taskId],
    );
    if (!t) continue;
    const ev = await createPlannedBlock(t, c.start, c.end, c.part, reminderMin, c.reason);
    ids.push(ev.id);
    if (!first.has(t.id)) first.set(t.id, ev.id);
    planned.push({ taskId: t.id, title: t.title, start: new Date(c.start).toISOString(), end: new Date(c.end).toISOString(), late: false, part: c.part });
  }
  for (const [taskId, eventId] of first) {
    await linkEvent(taskId, eventId);
  }
  return { ids, planned };
}

/**
 * Akıllı planlama v2 (Motion / Sunsama esinli):
 *  - Görevler puanla sıralanır: son tarih, öncelik, günün en önemli 3 işi, bugüne ayrılma, erteleme, proje hedef açığı.
 *  - Parçalama: chunk_min dolu iş o uzunlukta bölünür; uzun işler (90 dk üzeri) kullanıcı "bölünmez" demediyse
 *    en az 25 dk'lık parçalara ayrılır ve mümkünse farklı günlere dağıtılır.
 *  - Günlük sınır: bir güne konan görev bloklarının toplamı dailyMaxMinutes'ı aşmaz.
 *  - Mola: bloklar arasında bufferMin; 90 dk kesintisiz çalışmadan sonra longBreakMin.
 *  - Zaman tercihi ve enerji uyumu: derin iş verimli saatlere, hafif iş düşük enerjili saatlere.
 *  - Gerçekçi süre: geçmiş sapma çarpanı ve ×1.2 payıyla hesaplanır; geceye sıkıştırılmaz.
 *  - Son tarih: önce son tarihten önceki boşluklar; hiç yoksa sonrası ("geç" olarak işaretlenir).
 */
export async function autoPlan(opts: PlanOptions = {}): Promise<PlanResult> {
  const s = await getSettings();
  const now = Date.now();
  const from = Math.max(now, opts.fromMs ?? 0);
  const today = await subjectiveDate(now);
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

  const ignore = opts.ignoreEventIds ?? [];
  const notIgnored = ignore.length ? `AND e.id NOT IN (${ignore.map(() => "?").join(",")})` : "";

  let tasks = withDays(
    // scheduled: bitmemiş bloklar + (açıksa) son 7 günde bitmiş ama yanıtlanmamış bloklar. Yanıtlanmamış geçmiş blok
    // yapılmış olabilir; sıradan "Planla" onu tekrar yerleştirmez (kayan iş yeniden plan önerisinden geçer).
    await all<Task & { scheduled: number; cat_area: string | null }>(
      `SELECT t.*, p.area AS cat_area,
         (SELECT (COALESCE(SUM(e.end_ms - e.start_ms), 0) / 60000)::int FROM events e WHERE e.task_id = t.id AND e.deleted = 0 AND e.user_id = @me
           AND (e.end_ms > ? OR (? = 1 AND e.end_ms > ? AND NOT EXISTS (SELECT 1 FROM block_outcomes o WHERE o.event_id = e.id AND o.user_id = @me))) ${notIgnored}) AS scheduled,
         ${MY_DAYS}
       FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
       WHERE t.status = 'todo' AND ${VISIBLE} AND ${ASSIGNED_TO_ME}`,
      [now, opts.countUnansweredPast === false ? 0 : 1, now - 7 * 864e5, ...ignore],
    ),
  );
  if (opts.taskIds?.length) tasks = tasks.filter((t) => opts.taskIds!.includes(t.id));
  // Alt görevi olan ana görevleri değil, alt görevleri planla.
  const parents = new Set(tasks.filter((t) => t.parent_id).map((t) => t.parent_id));
  // Süre, kategorideki geçmiş sapmaya göre düzeltilir; üstüne gerçekçi plan payı (%20) eklenir.
  // Dijital ikizde bir proje için elle girilen oran, alan/tahmin çarpanının önüne geçer.
  const learned = new Map(
    estimateDeviation(await analysisRecords(now - 90 * 864e5), "project")
      .filter((d) => d.key !== "genel" && d.n >= 3)
      .map((d) => [d.key, d.ratio]),
  );
  const multiplierFor = (t: Task & { cat_area?: string | null }) => {
    const manual = t.project_id ? Number(s.twin[`ratio:project:${t.project_id}`]) : NaN;
    if (Number.isFinite(manual) && manual >= 0.5 && manual <= 3) return manual;
    const own = t.project_id ? learned.get(t.project_id) : undefined;
    return own != null ? Math.min(3, Math.max(0.5, own)) : insight.multiplierFor(t.cat_area ?? "genel");
  };
  const needMin = (t: Task & { cat_area?: string | null }) =>
    // Bloklar 5 dakikalık ızgaraya otursun diye yukarı yuvarlanır
    Math.max(5, Math.ceil((adjustEstimate(t.duration_min, multiplierFor(t)) * 1.2) / 5) * 5);
  tasks = tasks.filter((t) => !parents.has(t.id) && needMin(t) - Number(t.scheduled) >= 5);
  const rankDay = opts.rankDate ?? today;
  const projectStats = await listProjectStats();
  const projects = new Map(projectStats.map((p) => [p.id, p]));
  const ranked = tasks.map((t) => {
    const p = t.project_id ? projects.get(t.project_id) : undefined;
    const gap = p && p.weekly_hours > 0 ? Math.max(0, p.weekly_hours - p.week_done_h - p.week_planned_h) / p.weekly_hours : 0;
    const r = scoreTask(
      {
        id: t.id,
        title: t.title,
        priority: t.priority,
        due: t.due,
        energy: t.energy,
        postponed: t.postponed,
        projectGap: gap,
        top: t.top_date === rankDay,
        plannedToday: Boolean(t.planned_date && t.planned_date <= rankDay),
      },
      { now: new Date(now), tzOffsetMin: insight.tzOffsetMin, profile: insight.profile },
    );
    return { t, score: r.score, reasons: r.reasons };
  });
  ranked.sort(
    (a, b) =>
      b.score - a.score ||
      (a.t.due ?? "9999").localeCompare(b.t.due ?? "9999") ||
      a.t.priority - b.t.priority ||
      a.t.created_at.localeCompare(b.t.created_at),
  );
  tasks = ranked.map((r) => r.t);
  const reasons = new Map(ranked.map((r) => [r.t.id, r.reasons]));

  // Son tarihli hazırlık işleri için boşluklar son tarihe kadar hesaplanır; öbür işler plan ufkunda kalır.
  const midnight = new Date(from).setHours(0, 0, 0, 0);
  const backward = (t: Task) => turMu(t.kind) && Boolean(t.due && t.due >= ymd(new Date(from)));
  const span = Math.max(horizon, ...tasks.filter(backward).map((t) => Math.min(60, Math.round((parseYmd(t.due!).getTime() - midnight) / 864e5) + 1)));
  const cut = addDays(new Date(midnight), horizon).getTime();
  let slots = await freeSlots(from, span, ignore);
  const energy = await energyBetween(from, addDays(new Date(from), span).getTime());
  const result: PlanResult = { planned: [], unplanned: [] };
  const buffer = s.bufferMin * MIN;

  // Her güne halihazırda konmuş görev blokları (günlük sınır için)
  const load = new Map<string, number>();
  // Takvimdeki ve yeni konan görev blokları (mola kuralları için)
  const placedBlocks: Slot[] = [];
  const horizonEnd = addDays(new Date(from), span + 1).getTime();
  const templates = await templateDays(from, horizonEnd);
  // Ortak projelerdeki işler önce ikinizin de boş olduğu saatlere denenir.
  const sharedProjects = new Set(projectStats.filter((p) => p.shared).map((p) => p.id));
  const isShared = (t: Task) => Boolean(t.project_id && sharedProjects.has(t.project_id));
  const common = tasks.some(isShared) ? await ortakBosluklar(slots, from, span) : [];
  for (const e of await listEvents(from - 864e5, horizonEnd)) {
    if (!e.task_id || e.all_day || ignore.includes(e.id)) continue;
    placedBlocks.push({ start: e.start_ms, end: e.end_ms });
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
    if (backward(t)) {
      const spec = oturumSureleri(remaining / MIN, { bolum: t.units, parcaDk: t.chunk_min, tekrar: t.kind === "sinav" && !Number(t.scheduled) });
      const r = geriyeDagit({
        slots,
        ...spec,
        sonTarih: t.due!,
        blocks: placedBlocks,
        bufferMs: buffer,
        longBreakMs: s.longBreakMin * MIN,
        yuk: load,
        sinir: (d) => enerjiSiniri(energy.get(d), gunSiniri(templates.get(d), s.dailyMaxMinutes)),
      });
      let first: string | null = null;
      for (const [i, o] of r.oturumlar.entries()) {
        // Kısa ufuklu planlamada (yalnızca bugün) sonraki günlerin oturumları yazılmaz.
        if (opts.days && o.start >= cut) continue;
        const label = r.oturumlar.length > 1 ? `${i + 1}/${r.oturumlar.length}` : undefined;
        const reason = o.tekrar ? "tekrar oturumu" : o.payda ? "son güne kaldı" : "son tarihten geriye hazırlık";
        const ev = dry ? { id: "" } : await createPlannedBlock(t, o.start, o.end, label, s.reminderMin, reason);
        first ??= ev.id || null;
        placedBlocks.push({ start: o.start, end: o.end });
        const k = ymd(new Date(o.start));
        load.set(k, (load.get(k) ?? 0) + (o.end - o.start));
        result.planned.push({ taskId: t.id, title: t.title, start: new Date(o.start).toISOString(), end: new Date(o.end).toISOString(), late: false, part: label, reason });
      }
      slots = subtractBusy(slots, r.oturumlar, buffer);
      if (first) await linkEvent(t.id, first);
      if (r.eksikDk >= 5) result.unplanned.push({ taskId: t.id, title: t.title, minutesLeft: r.eksikDk, reason: "", risk: true });
      continue;
    }

    // Uzun işler varsayılan olarak en az 25 dk'lık parçalara bölünür; "bölünmez" işaretliyse tek blok kalır.
    const split = t.no_split ? 0 : t.chunk_min ? Math.max(25, t.chunk_min) * MIN : needMin(t) > 90 ? 50 * MIN : 0;
    const chunk = split || remaining;
    const totalParts = Math.max(1, Math.ceil(remaining / chunk));
    const deadline = t.due ? addDays(new Date(`${t.due}T00:00:00`), 1).getTime() : Infinity;
    const usedDays = new Set<string>();
    let part = 0;
    let firstEventId: string | null = null;

    while (remaining >= 5 * MIN) {
      const len = nextChunk(remaining, chunk);

      // Kısıtları sırayla gevşet: (enerji, gün dağıtımı, zaman tercihi, son tarih). Günlük sınır her zaman korunur.
      // Derin işler önce verimli saatlere, hafif işler verimli saatlerin dışındaki boşluklara denenir.
      type Pass = { spread: boolean; pref: boolean; beforeDue: boolean; eng: "best" | "avoid" | null; ortak?: boolean };
      const base: Pass[] = [
        { spread: true, pref: true, beforeDue: true, eng: null },
        { spread: false, pref: true, beforeDue: true, eng: null },
        { spread: false, pref: false, beforeDue: true, eng: null },
        { spread: false, pref: false, beforeDue: false, eng: null },
      ];
      const eng = t.energy === "derin" ? "best" : t.energy === "hafif" ? "avoid" : null;
      const own: Pass[] = eng ? [{ ...base[0], eng }, { ...base[1], eng }, ...base] : base;
      const passes: Pass[] =
        common.length && isShared(t) ? [...own.filter((p) => p.beforeDue).map((p) => ({ ...p, ortak: true })), ...own] : own;
      let found: { idx: number; win: Slot; late: boolean; eng: "best" | "avoid" | null; ortak?: boolean } | null = null;
      for (const p of passes) {
        for (let i = 0; i < slots.length; i++) {
          let win = clip(slots[i], p.pref ? t.time_pref : null);
          if (win.start >= cut) continue;
          const level = energy.get(ymd(new Date(win.start)));
          // Yorgun günde derin iş öğleden önceye konmaz
          if (t.energy === "derin" && derinErken(level, win.start)) {
            win = { start: new Date(win.start).setHours(12, 0, 0, 0), end: win.end };
            if (win.end - win.start < len) continue;
          }
          if (p.ortak) {
            const c = ortakParca(win, common, len);
            if (!c) continue;
            win = c;
          }
          const deep = enerjiDerin(level, derinSaatler(templates.get(ymd(new Date(win.start))), best));
          if (p.eng === "best") {
            const c = clipToHourWindows(win, deep, len);
            if (!c) continue;
            win = c;
          }
          const at = earliestStart(win, len, placedBlocks, buffer, s.longBreakMin * MIN);
          if (at == null) continue;
          win = { start: at, end: win.end };
          // Mola kaydırması ortak aralığın dışına taşırmasın
          if (p.ortak && !ortakParca(win, common, len)) continue;
          if (p.eng === "avoid" && inHourWindows(win.start, deep)) continue;
          const k = ymd(new Date(win.start));
          if (p.spread && split && usedDays.has(k)) continue;
          if (p.beforeDue && win.start + len > deadline) continue;
          const max = enerjiSiniri(energy.get(k), gunSiniri(templates.get(k), s.dailyMaxMinutes));
          if (max !== null && (load.get(k) ?? 0) + len > max) continue;
          found = { idx: i, win, late: win.start + len > deadline, eng: p.eng, ortak: p.ortak };
          break;
        }
        if (found) break;
      }
      if (!found) break;

      const start = found.win.start;
      const end = start + len;
      const k = ymd(new Date(start));
      part++;
      const partLabel = totalParts > 1 ? `${part}/${totalParts}` : undefined;
      const why = [...(reasons.get(t.id) ?? []).slice(0, 2)];
      if (found.ortak) why.unshift("ikinizin de boş olduğu saat");
      if (found.eng === "best") why.push("verimli saatine kondu");
      else if (found.eng === "avoid") why.push("enerjinin düşük olduğu saate kondu");
      if (t.no_split && needMin(t) > 90) why.push("bölünmez işaretli");
      const reason = why.slice(0, 3).join(" · ");
      const ev = dry ? { id: "" } : await createPlannedBlock(t, start, end, partLabel, s.reminderMin, reason);
      firstEventId ??= ev.id || null;

      // Kullanılan kısmı boşluktan çıkar (pencere yüzünden ortadan kesildiyse iki parçaya böl)
      const sl = slots[found.idx];
      const pieces: Slot[] = [];
      placedBlocks.push({ start, end });
      if (start - buffer - sl.start >= STEP) pieces.push({ start: sl.start, end: start - buffer });
      const rest = ceilStep(end + buffer);
      if (sl.end - rest >= STEP) pieces.push({ start: rest, end: sl.end });
      slots.splice(found.idx, 1, ...pieces);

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
        reason,
      });
    }

    if (firstEventId && !dry) await linkEvent(t.id, firstEventId);
    if (remaining >= 5 * MIN) {
      result.unplanned.push({ taskId: t.id, title: t.title, minutesLeft: Math.round(remaining / MIN), reason: "", risk: Boolean(t.due) });
    }
  }
  if (result.unplanned.length) {
    // Sığmayanlar geceye sıkıştırılmaz: planlanan aralıktan sonraki en uygun gün önerilir.
    const after = new Date(from);
    after.setHours(0, 0, 0, 0);
    const later = await freeSlots(from, horizon + 7, ignore);
    const day = horizon > 1 ? "" : ymd(new Date(from)) === today ? "bugün " : "o gün ";
    for (const u of result.unplanned) {
      Object.assign(
        u,
        sigmayanOneri({
          risk: Boolean(u.risk),
          eksik: formatMinutes(u.minutesLeft),
          onEk: day,
          slots: later,
          needMs: u.minutesLeft * MIN,
          afterMs: addDays(after, horizon).getTime(),
        }),
      );
    }
  }
  return result;
}

/**
 * Kayan işler: son 7 günde bitiş saati geçmiş, yanıtlanmamış (ya da yarım/yapılmadı denmiş) bloğu olan
 * ve kalan süresi hâlâ takvimde karşılanmamış görevler. Tamamlanan bloklar kayma sayılmaz.
 */
export async function findSlipped(minAgeMs = 0, skipHeld = false): Promise<{ missed: MissedBlock[]; taskIds: string[] }> {
  const now = Date.now();
  // minAgeMs: yalnızca bitişi bu kadar süre önce geçmiş bloklar (otomatik modda, kullanıcıya yanıt vermesi için süre tanır)
  const cutoff = now - minAgeMs;
  // Gün şablonunun sabit bloklarıyla çakışanlar da takvim çakışması gibi yeniden planlanır
  const clash = await conflictingBlocks(await templateDays(now, addDays(new Date(now), 60).getTime()));
  const rows = await all<SlipRow>(
    `SELECT e.id AS event_id, t.id AS task_id, t.title, e.start_ms, e.end_ms, o.outcome,
       COALESCE((SELECT u.duration_min FROM task_user u WHERE u.task_id = t.id AND u.user_id = @me), t.duration_min) AS duration_min, COALESCE(p.area, 'genel') AS cat,
       (SELECT (COALESCE(SUM(f.end_ms - f.start_ms), 0) / 60000)::int FROM events f
         WHERE f.task_id = t.id AND f.user_id = @me AND f.deleted = 0 AND f.id <> e.id AND f.end_ms > ?) AS future
     FROM events e JOIN tasks t ON t.id = e.task_id LEFT JOIN projects p ON p.id = t.project_id
       LEFT JOIN block_outcomes o ON o.event_id = e.id AND o.user_id = @me
     WHERE e.user_id = @me AND e.deleted = 0 AND e.auto_plan = 1 AND t.status = 'todo' AND ${VISIBLE}
       AND (
         (e.end_ms < ? AND e.end_ms > ?)
         OR EXISTS (SELECT 1 FROM events x WHERE x.user_id = e.user_id AND x.deleted = 0 AND x.auto_plan = 0
                    AND x.all_day = 0 AND x.start_ms < e.end_ms AND x.end_ms > e.start_ms)
         ${clash.length ? `OR e.id IN (${clash.map(() => "?").join(",")})` : ""}
       )
       AND (o.outcome IS NULL OR o.outcome IN ('skipped', 'partial'))
       AND (? = 0 OR NOT EXISTS (SELECT 1 FROM plan_hold h WHERE h.event_id = e.id AND h.user_id = @me))
     ORDER BY e.start_ms`,
    [now, cutoff, now - 7 * 864e5, ...clash, skipHeld ? 1 : 0],
  );
  // Bloğunda odak oturumu yapılmış iş kaymış sayılmaz; "Bitti / Yarım" yanıtı beklenir.
  const focused = await all<{ task_id: string; started_at: string }>(
    "SELECT task_id, started_at FROM focus_sessions WHERE user_id = @me AND task_id IS NOT NULL AND abandoned = 0 AND started_at >= ?",
    [new Date(now - 8 * 864e5).toISOString()],
  );
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    const worked = focused.some((f) => {
      const at = Date.parse(f.started_at);
      return f.task_id === r.task_id && at >= Number(r.start_ms) - 30 * MIN && at < Number(r.end_ms);
    });
    if (r.outcome === null && worked) rows.splice(i, 1);
  }
  const known = new Set(rows.map((r) => r.event_id));
  const pushed = new Set<string>();
  for (const r of await overrun(now, skipHeld)) {
    pushed.add(r.event_id);
    if (!known.has(r.event_id)) rows.push(r);
  }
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
      ...(pushed.has(r.event_id) ? { overrun: true } : {}),
    })),
    taskIds: [...new Set(live.map((r) => r.task_id))],
  };
}

type SlipRow = {
  event_id: string;
  task_id: string;
  title: string;
  start_ms: number;
  end_ms: number;
  outcome: string | null;
  duration_min: number;
  cat: string;
  future: number;
};

/** Planlanandan uzun süren odak oturumu yüzünden yerinden olan bloklar (arkadan gelen zincir dahil). */
async function overrun(now: number, skipHeld: boolean): Promise<SlipRow[]> {
  const [focus, blocks, s] = await Promise.all([
    all<{ task_id: string; started_at: string; minutes: number }>(
      "SELECT task_id, started_at, minutes FROM focus_sessions WHERE user_id = @me AND task_id IS NOT NULL AND abandoned = 0 AND started_at >= ?",
      [new Date(now - 864e5).toISOString()],
    ),
    all<SlipRow & { held: number }>(
      `SELECT e.id AS event_id, t.id AS task_id, t.title, e.start_ms, e.end_ms, o.outcome,
         COALESCE((SELECT u.duration_min FROM task_user u WHERE u.task_id = t.id AND u.user_id = @me), t.duration_min) AS duration_min,
         COALESCE(p.area, 'genel') AS cat,
         (SELECT (COALESCE(SUM(f.end_ms - f.start_ms), 0) / 60000)::int FROM events f
           WHERE f.task_id = t.id AND f.user_id = @me AND f.deleted = 0 AND f.id <> e.id AND f.end_ms > ?) AS future,
         (SELECT COUNT(*)::int FROM plan_hold h WHERE h.event_id = e.id AND h.user_id = @me) AS held
       FROM events e JOIN tasks t ON t.id = e.task_id LEFT JOIN projects p ON p.id = t.project_id
         LEFT JOIN block_outcomes o ON o.event_id = e.id AND o.user_id = @me
       WHERE e.user_id = @me AND e.deleted = 0 AND e.auto_plan = 1 AND t.status = 'todo' AND ${VISIBLE}
         AND e.start_ms > ? AND e.start_ms < ?`,
      [now, now - 864e5, now + 864e5],
    ),
    getSettings(),
  ]);
  const ids = overrunBlocks(
    blocks.map((b) => ({ eventId: b.event_id, taskId: b.task_id, startMs: Number(b.start_ms), endMs: Number(b.end_ms) })),
    focus.map((f) => ({ taskId: f.task_id, startMs: Date.parse(f.started_at), endMs: Date.parse(f.started_at) + f.minutes * MIN })),
    now,
    s.bufferMin * MIN,
  );
  return blocks.filter((b) => ids.includes(b.event_id) && b.outcome === null && !(skipHeld && b.held));
}

export type CatchUpProposal = ReplanProposal & { unplanned: PlanResult["unplanned"] };

/**
 * Gün kaydığında yeniden plan ÖNERİSİ: hiçbir şeyi değiştirmez; hangi işin nereye taşınacağını hesaplar.
 * Dönen `drops` ve `creates` listeleri, kullanıcı onaylarsa applyCatchUp'a aynen geri verilir.
 */
export async function catchUpProposal(minAgeMs = 0, skipHeld = false): Promise<CatchUpProposal> {
  const { missed, taskIds } = await findSlipped(minAgeMs, skipHeld);
  if (!missed.length) return { items: [], drops: [], creates: [], moved: 0, unplanned: [] };
  const r = await autoPlan({ taskIds, dryRun: true, countUnansweredPast: false, ignoreEventIds: missed.map((m) => m.eventId) });
  return { ...buildProposal(missed, r.planned, r.unplanned), unplanned: r.unplanned };
}

export type CatchUpPayload = { drops: string[]; creates: { taskId: string; start: string; end: string; part?: string; reason?: string }[] };

/** Onaylanan öneri artık geçerli değil (arada plan, takvim ya da zaman değişti). */
export class ProposalChanged extends Error {
  constructor() {
    super("Plan sen bakarken değişti; öneri güncellendi. Yeni öneriye bir daha bak ve onayla.");
  }
}

const GRACE_MS = 10 * MIN;

/**
 * Onaylanan öneriyi, gösterilenle aynı biçimde uygular: yanıtsız kalan bloklar "yapılmadı" olarak kaydedilir
 * (erteleme sayacı artar), takvimden kaldırılır ve önerideki bloklar oluşturulur. Öneri hâlâ geçerli değilse
 * (kayan iş listesi değişmiş, blok geçmişte kalmış ya da boşlukta yer kalmamış) ProposalChanged fırlatılır;
 * hiçbir şey yazılmaz.
 */
export async function applyCatchUp(
  input: CatchUpPayload,
  opts: { minAgeMs?: number; undo?: boolean; skipHeld?: boolean } = {},
): Promise<{ planned: PlannedBlock[]; moved: number; undoId?: string; label?: string }> {
  const now = Date.now();
  const { missed, taskIds } = await findSlipped(opts.minAgeMs ?? 0, opts.skipHeld ?? Boolean(opts.undo));
  const drops = [...new Set(input.drops ?? [])].sort();
  const open = missed.filter((m) => !m.hasOutcome);
  const freshDrops = open.map((m) => m.eventId).sort();
  if (!missed.length || drops.length !== freshDrops.length || drops.some((d, i) => d !== freshDrops[i])) throw new ProposalChanged();

  const creates = (input.creates ?? []).map((c) => ({ ...c, s: Date.parse(c.start), e: Date.parse(c.end) })).sort((a, b) => a.s - b.s);
  const known = new Set(taskIds);
  for (let i = 0; i < creates.length; i++) {
    const c = creates[i];
    if (!known.has(c.taskId) || !Number.isFinite(c.s) || !Number.isFinite(c.e) || c.e - c.s < 5 * MIN) throw new ProposalChanged();
    if (c.s < now - GRACE_MS) throw new ProposalChanged();
    if (i > 0 && c.s < creates[i - 1].e) throw new ProposalChanged();
  }
  const s = await getSettings();
  if (creates.length) {
    // Son tarihli işin yeni oturumu plan ufkundan ileride olabilir
    const reach = Math.max(s.planDays, Math.ceil((Math.max(...creates.map((c) => c.e)) - now) / 864e5) + 1);
    const slots = await freeSlots(now - GRACE_MS, Math.min(62, reach), missed.map((m) => m.eventId));
    for (const c of creates) if (!slots.some((x) => x.start <= c.s && c.e <= x.end)) throw new ProposalChanged();
  }

  // Geri alma görüntüsü: silinen blokların eski hâli, eklenen kayıtlar (yalnızca otomatik modda saklanır)
  const snap = emptySnapshot("yenidenplan", "");
  const bumped = new Set<string>();
  for (const m of open) {
    // Henüz başlamamış (takvimle çakıştığı için taşınan) ya da uzayan iş yüzünden yerinden olan blok
    // "yapılmadı" ya da erteleme sayılmaz.
    const missedByUser = m.startMs <= now && !m.overrun;
    const t = await get<{ energy: string | null }>("SELECT energy FROM tasks t WHERE t.id = ? AND " + VISIBLE, [m.taskId]);
    const old = opts.undo
      ? await get<{ title: string; description: string; location: string; calendar_id: string; color_id: string | null; reminder_min: number | null }>(
          "SELECT title, description, location, calendar_id, color_id, reminder_min FROM events WHERE id = ? AND user_id = @me AND task_id IS NOT NULL",
          [m.eventId],
        )
      : undefined;
    const link = opts.undo ? await get<{ id: string }>("SELECT id FROM tasks WHERE id = ? AND event_id = ?", [m.taskId, m.eventId]) : undefined;
    const ins = !missedByUser ? { changes: 0 } : await run(
      `INSERT INTO block_outcomes (id, user_id, event_id, task_id, planned_min, actual_min, estimate_min, outcome, energy, start_ms, created_at)
       VALUES (?, @me, ?, ?, ?, 0, 0, 'skipped', ?, ?, ?) ON CONFLICT (user_id, event_id) DO NOTHING`,
      [uid(), m.eventId, m.taskId, Math.max(5, Math.round((m.endMs - m.startMs) / MIN)), t?.energy ?? null, m.startMs, nowIso()],
    );
    if (ins.changes) snap.outcomes.push(m.eventId);
    if (missedByUser && !bumped.has(m.taskId)) {
      bumped.add(m.taskId);
      await bumpPostponed(m.taskId);
      snap.bumped.push(m.taskId);
    }
    try {
      await deleteEvent(m.eventId);
      if (old) {
        const b: BlockSnap = {
          id: m.eventId,
          taskId: m.taskId,
          title: old.title,
          description: old.description,
          location: old.location,
          startMs: m.startMs,
          endMs: m.endMs,
          calendarId: old.calendar_id,
          colorId: old.color_id,
          reminderMin: old.reminder_min,
          linked: Boolean(link),
        };
        snap.dropped.push(b);
      }
    } catch {
      // Salt okunur takvimdeki bir blok taşınamaz; bağlantıyı koparıp yeniden planla.
      await run("UPDATE events SET task_id = NULL WHERE id = ?", [m.eventId]);
      snap.detached.push({ id: m.eventId, taskId: m.taskId });
    }
  }

  const planned: PlannedBlock[] = [];
  const first = new Map<string, string>();
  for (const c of creates) {
    const t = await get<{ id: string; title: string; notes: string; priority: number }>(
      "SELECT t.id, t.title, t.notes, t.priority FROM tasks t WHERE t.id = ? AND " + VISIBLE,
      [c.taskId],
    );
    if (!t) continue;
    const ev = await createPlannedBlock(t, c.s, c.e, c.part, s.reminderMin, c.reason);
    snap.created.push(ev.id);
    if (!first.has(t.id)) first.set(t.id, ev.id);
    planned.push({ taskId: t.id, title: t.title, start: new Date(c.s).toISOString(), end: new Date(c.e).toISOString(), late: false, part: c.part });
  }
  for (const [taskId, eventId] of first) {
    await linkEvent(taskId, eventId);
  }
  if (!opts.undo) return { planned, moved: missed.length };

  const today = parseYmd(await subjectiveDate(now)).getTime();
  const offsets = planned.map((p) => Math.round((parseYmd(ymd(new Date(p.start))).getTime() - today) / 864e5));
  const titles = [...new Set(missed.map((m) => m.title))];
  snap.label = replanLabel(titles, offsets);
  if (!snapshotChanged(snap)) return { planned, moved: missed.length };
  return { planned, moved: missed.length, undoId: await saveUndo(snap), label: snap.label };
}

/**
 * Kendini onarma: takvim değişince ya da blok kayınca planı düzeltir.
 * Küçük değişiklik (aynı gün, sıra korunur, en fazla 2 saat ve 3 blok) her modda kendiliğinden yapılır;
 * büyük değişiklik (başka güne taşıma, 3'ten çok blok) yalnızca otomatik modda uygulanır, öneri modunda ekranda önerilir.
 */
export async function selfHeal(minAgeMs: number, mode: "oneri" | "otomatik") {
  const p = await catchUpProposal(minAgeMs, true);
  if (!p.items.length || (!p.drops.length && !p.creates.length)) return null;
  const small = isSmallChange(p, p.unplanned.length, await subjectiveDate(Date.now()));
  if (mode !== "otomatik" && !small) return null;
  try {
    const r = await applyCatchUp({ drops: p.drops, creates: p.creates }, { minAgeMs, undo: true });
    return r.undoId ? { undoId: r.undoId, label: r.label ?? "Plan güncellendi", moved: r.moved, small } : null;
  } catch (e) {
    if (e instanceof ProposalChanged) return null;
    throw e;
  }
}
