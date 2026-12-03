import { addDays, all, get, nowIso, parseYmd, run } from "./db";
import {
  coachSentences,
  completionRate,
  dayKey,
  estimateDeviation,
  groupWeeks,
  heatmap,
  plannedVsActual,
  type AnalysisRecord,
  type CoachSentence,
} from "./engine";
import { dayBounds, dayStatesBetween } from "./gun";
import { ENERGY_LOOKBACK_DAYS, energyRecords, getInsight, tzOffsetMin } from "./insight";
import { listProjectStats, weekRange } from "./projects";
import { listDoneBetween, listOpenTasks } from "./tasks";
import { AREAS } from "./types";
import { listUsers } from "./users";

const AREA_LABELS: Record<string, string> = Object.fromEntries(Object.entries(AREAS).map(([k, v]) => [k, v.label]));

/** Blok sonuçları + bloğa bağlı olmayan odak oturumları; bu kullanıcının kayıtları. */
export async function analysisRecords(fromMs: number): Promise<AnalysisRecord[]> {
  const [blocks, focus] = await Promise.all([
    all<{
      start_ms: number; planned_min: number; actual_min: number; estimate_min: number; outcome: AnalysisRecord["outcome"];
      energy: AnalysisRecord["energy"] | null; task_id: string | null; pid: string | null; pname: string | null; area: string | null;
    }>(
      `SELECT o.start_ms, o.planned_min, o.actual_min, o.estimate_min, o.outcome, o.energy, o.task_id,
              p.id AS pid, p.name AS pname, p.area
       FROM block_outcomes o LEFT JOIN tasks t ON t.id = o.task_id LEFT JOIN projects p ON p.id = t.project_id
       WHERE o.user_id = @me AND o.start_ms >= ?`,
      [fromMs],
    ),
    all<{ started_at: string; minutes: number; task_id: string | null; energy: AnalysisRecord["energy"] | null; pid: string | null; pname: string | null; area: string | null }>(
      `SELECT f.started_at, f.minutes, f.task_id, t.energy, p.id AS pid, p.name AS pname, p.area
       FROM focus_sessions f LEFT JOIN tasks t ON t.id = f.task_id LEFT JOIN projects p ON p.id = t.project_id
       WHERE f.user_id = @me AND f.abandoned = 0 AND f.started_at >= ?`,
      [new Date(fromMs).toISOString()],
    ),
  ]);
  const out: AnalysisRecord[] = blocks.map((b) => ({
    start: new Date(Number(b.start_ms)).toISOString(),
    plannedMin: b.planned_min,
    actualMin: b.actual_min,
    estimateMin: b.estimate_min,
    outcome: b.outcome,
    energy: b.energy ?? undefined,
    projectId: b.pid,
    projectName: b.pname,
    area: b.area,
  }));
  for (const f of focus) {
    const t = Date.parse(f.started_at);
    const inside = blocks.some(
      (b) => b.task_id && b.task_id === f.task_id && t >= Number(b.start_ms) - 30 * 60_000 && t <= Number(b.start_ms) + (b.planned_min + 60) * 60_000,
    );
    if (inside) continue;
    out.push({
      start: f.started_at, plannedMin: 0, actualMin: f.minutes, estimateMin: 0, outcome: "done", energy: f.energy ?? undefined,
      projectId: f.pid, projectName: f.pname, area: f.area, focusOnly: true,
    });
  }
  return out;
}

/** Öznel günün başından n gün önce/sonra (gece yarısı, ms). */
const dayStartMs = async (n: number) => addDays(parseYmd((await dayBounds(Date.now())).date), n).getTime();

/** İstatistik sayfası: planlanan/gerçekleşen, sapma, ısı haritası. */
export async function getAnalysis(days: number, mode: "saat" | "gun") {
  const from = await dayStartMs(-(days - 1));
  const tz = tzOffsetMin();
  // Verim kayıtları istek başına bir kez çekilir; profil için en az varsayılan geriye bakış kadar.
  const energyFrom = Math.min(from, Date.now() - ENERGY_LOOKBACK_DAYS * 864e5);
  const energy = await energyRecords(energyFrom);
  const [recs, states, insight] = await Promise.all([
    analysisRecords(from),
    dayStatesBetween(from - 2 * 864e5, Date.now() + 864e5),
    getInsight(energy),
  ]);
  const today = dayKey(Date.now(), tz);
  const perDay = plannedVsActual(recs, today, days, tz);
  const weeks = days > 7 ? groupWeeks(perDay) : [];
  const sum = perDay.reduce(
    (a, d) => ({ planned: a.planned + d.planned, actual: a.actual + d.actual, done: a.done + d.done, partial: a.partial + d.partial, skipped: a.skipped + d.skipped }),
    { planned: 0, actual: 0, done: 0, partial: 0, skipped: 0 },
  );
  const dayStarts: Record<string, number> = {};
  for (const [k, v] of states) dayStarts[k] = v.startMs;
  const heat = heatmap(
    energy.filter((e) => Date.parse(e.start) >= from),
    { mode, tzOffsetMin: tz, dayStarts, defaultStartHour: insight.dayStartHour },
  );
  const answered = sum.done + sum.partial + sum.skipped;
  return {
    days: perDay,
    weeks,
    totals: { ...sum, rate: completionRate(sum), answered },
    byProject: estimateDeviation(recs, "project").slice(0, 8),
    byArea: estimateDeviation(recs, "area").map((d) => ({ ...d, label: AREA_LABELS[d.key] ?? "Genel" })),
    heat,
  };
}

/** Kural tabanlı koç cümleleri (bu haftanın verisiyle). */
export async function getCoach(): Promise<{ sentences: CoachSentence[]; answered: number }> {
  const { start, end } = await weekRange(new Date());
  const [recs, tasks, projects, insight] = await Promise.all([
    analysisRecords(await dayStartMs(-28)),
    listOpenTasks(),
    listProjectStats(start),
    getInsight(),
  ]);
  const weekRecs = recs.filter((r) => {
    const t = Date.parse(r.start);
    return t >= start.getTime() && t < end.getTime();
  });
  const deepBlocks = weekRecs.filter((r) => !r.focusOnly && r.energy === "derin");
  const deepPlanned = deepBlocks.reduce((a, r) => a + r.plannedMin, 0);
  const deepDone = deepBlocks.reduce((a, r) => a + (r.outcome === "done" ? r.plannedMin : r.outcome === "partial" ? r.actualMin : 0), 0);
  const best = insight.best[0];
  const sentences = coachSentences({
    postponed: tasks.filter((t) => (t.postponed ?? 0) >= 3).map((t) => ({ id: t.id, title: t.title, postponed: t.postponed })),
    areaDeviation: estimateDeviation(recs, "area"),
    areaLabels: AREA_LABELS,
    energySamples: recs.length,
    bestWindow: best ? { startHour: best.startHour, endHour: (best.startHour + best.hours) % 24 } : null,
    deep: deepPlanned > 0 ? { plannedMin: deepPlanned, doneMin: deepDone } : null,
    behind: behindGoal(projects),
  });
  return { sentences, answered: recs.filter((r) => !r.focusOnly).length };
}

type PS = Awaited<ReturnType<typeof listProjectStats>>[number];

/** Hedefi olup (yapılan + planlanan) süresi hedefin altında kalan aktif projeler; en çok geride olan önce. */
export function behindGoal(projects: PS[]) {
  return projects
    .filter((p) => p.status === "active" && p.weekly_hours > 0 && p.week_done_h + p.week_planned_h < p.weekly_hours)
    .map((p) => ({ id: p.id, name: p.name, doneH: p.week_done_h, goalH: p.weekly_hours, plannedH: p.week_planned_h }))
    .sort((a, b) => b.goalH - b.doneH - (a.goalH - a.doneH));
}

/** Haftalık özet: proje saatleri/hedef, geride kalanlar, sürekli kayan işler, ortak işler (özel işler görünmez). */
export async function weeklySummary(offset: number) {
  const { start, end } = await weekRange(addDays(new Date(), offset * 7));
  const [projects, tasks, users, sharedDone, sharedOpen] = await Promise.all([
    listProjectStats(start),
    listOpenTasks(),
    listUsers(),
    all<{ id: string; title: string; who: string; project: string }>(
      `SELECT t.id, t.title, COALESCE(t.assignee, t.user_id) AS who, p.name AS project
       FROM tasks t JOIN projects p ON p.id = t.project_id AND p.shared = 1
       WHERE t.status = 'done' AND t.parent_id IS NULL AND t.completed_at >= ? AND t.completed_at < ? ORDER BY t.completed_at DESC`,
      [start.toISOString(), end.toISOString()],
    ),
    all<{ who: string; n: number }>(
      `SELECT COALESCE(t.assignee, t.user_id) AS who, COUNT(*)::int AS n
       FROM tasks t JOIN projects p ON p.id = t.project_id AND p.shared = 1
       WHERE t.status = 'todo' AND t.parent_id IS NULL GROUP BY 1`,
    ),
  ]);
  const active = projects.filter((p) => p.status === "active");
  const name = (id: string) => (id === "ikimiz" ? "İkimiz" : (users.find((u) => u.id === id)?.display_name ?? "Biri"));
  const whoIds = [...new Set([...users.map((u) => u.id), "ikimiz", ...sharedDone.map((d) => d.who), ...sharedOpen.map((o) => o.who)])];
  const shared = whoIds
    .map((id) => ({
      id,
      name: name(id),
      done: sharedDone.filter((d) => d.who === id).length,
      open: sharedOpen.find((o) => o.who === id)?.n ?? 0,
      recent: sharedDone.filter((d) => d.who === id).slice(0, 3).map((d) => d.title),
    }))
    .filter((s) => s.done || s.open);
  return {
    projects: active.filter((p) => p.weekly_hours > 0 || p.week_done_h > 0).map((p) => ({ id: p.id, name: p.name, color: p.color, doneH: p.week_done_h, plannedH: p.week_planned_h, goalH: p.weekly_hours })),
    behind: behindGoal(active),
    slipping: tasks
      .filter((t) => (t.postponed ?? 0) >= 3)
      .map((t) => ({ id: t.id, title: t.title, postponed: t.postponed }))
      .sort((a, b) => b.postponed - a.postponed)
      .slice(0, 6),
    shared,
    sharedTotalDone: sharedDone.length,
  };
}

// ---- Gün sonu kapanışı ----
const noteKey = (date: string) => `kapanis-${date}`;

/** Tarih verilmezse öznel gün (gece yarısından sonra uyanıkken dünün günü). */
export async function closingDate(date?: string | null): Promise<string> {
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : (await dayBounds(Date.now())).date;
}

export async function closingFor(date: string) {
  const b = await dayBounds(Date.now());
  const startMs = parseYmd(date).getTime();
  const endMs = date === b.date ? b.endMs : addDays(parseYmd(date), 1).getTime();
  const [open, done, note, outcomes] = await Promise.all([
    listOpenTasks(),
    listDoneBetween(new Date(startMs).toISOString(), new Date(endMs).toISOString()),
    get<{ content: string }>("SELECT content FROM journal WHERE user_id = @me AND date = ?", [noteKey(date)]),
    all<{ outcome: string }>("SELECT outcome FROM block_outcomes WHERE user_id = @me AND start_ms >= ? AND start_ms < ?", [startMs, endMs]),
  ]);
  const carried = open.filter(
    (t) => t.planned_date === date || t.top_date === date || (t.event_start && Date.parse(t.event_start) >= startMs && Date.parse(t.event_start) < endMs),
  );
  return {
    date,
    done: done.map((t) => ({ id: t.id, title: t.title })),
    carried: carried.slice(0, 8).map((t) => ({ id: t.id, title: t.title, minutes: t.duration_min, postponed: t.postponed ?? 0 })),
    note: note?.content ?? "",
    answers: outcomes.length,
  };
}

export async function saveClosingNote(date: string, content: string) {
  const text = content.slice(0, 500);
  await run(
    `INSERT INTO journal (user_id, date, content, mood, updated_at) VALUES (@me, ?, ?, NULL, ?)
     ON CONFLICT (user_id, date) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
    [noteKey(date), text, nowIso()],
  );
}
