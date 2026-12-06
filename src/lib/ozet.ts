import { addDays, all, get, parseYmd, run, ymd } from "./db";
import { closingFor, getCoach, analysisRecords } from "./analiz";
import {
  addDaysKey,
  completionRate,
  dayKey,
  eveningBrief,
  groupWeeks,
  middayBrief,
  morningBrief,
  plannedVsActual,
  skeletonBusy,
  weekdayIndex,
  type Brief,
  type FixedItem,
} from "./engine";
import { listEvents } from "./events";
import { dayBounds } from "./gun";
import { dayCapacityFor } from "./kapasite";
import { energyRecords, getInsight, tzOffsetMin } from "./insight";
import { listCourses } from "./courses";
import { listOutcomes } from "./outcomes";
import { freeSlots } from "./scheduler";
import { getSettings } from "./settings";
import { learningNote } from "./engine/twin";
import { twinEstimates } from "./twin";
import { listTasks } from "./tasks";
import { VISIBLE } from "./visibility";

/** Günün özetleri: veriyi toplar, saf brief.ts işlevleriyle cümleye çevirir, briefs tablosuna yazar. */

export type StoredBrief = Brief & { date: string; createdMs: number; key: string };
export type BriefKey = "sabah" | "gunici1" | "gunici2" | "aksam";

const M = 60_000;

async function buildMorning(now: number): Promise<Brief> {
  const b = await dayBounds(now);
  const s = await getSettings();
  const from = Math.max(now, b.state?.startMs ?? now);
  const energy = await energyRecords();
  const [events, courses, cap, slots, tasks, insight, coach] = await Promise.all([
    listEvents(b.startMs, b.endMs),
    listCourses(),
    dayCapacityFor(0),
    freeSlots(from, 1),
    listTasks(),
    getInsight(energy),
    getCoach(),
  ]);
  // Sabit saatler: dersler, iş/mesai bloğu ve görev dışı takvim etkinlikleri (çalışma oturumları sabit sayılmaz)
  const skel = (opts: Partial<Parameters<typeof skeletonBusy>[0]>) =>
    skeletonBusy({
      fromMs: b.startMs,
      toMs: b.endMs,
      courses: [],
      semesterStart: s.semesterStart,
      semesterEnd: s.semesterEnd,
      skipRanges: (s.examWeeks ?? []).filter((x) => x.skipClasses && x.start && x.end).map((x) => ({ start: x.start, end: x.end })),
      job: null,
      ...opts,
    }).filter((x) => x.start >= b.startMs && x.start < b.endMs);
  const fixed: FixedItem[] = [
    ...skel({ courses }).map((x) => ({ title: "Ders", startMs: x.start, endMs: x.end, kind: "ders" as const })),
    ...skel({ job: s.jobBlock }).map((x) => ({ title: "İş", startMs: x.start, endMs: x.end, kind: "is" as const })),
    ...events
      .filter((e) => !e.all_day && !e.task_id && !e.series_id?.startsWith("oturum:") && e.start_ms >= b.startMs)
      .map((e) => ({ title: e.title, startMs: e.start_ms, endMs: e.end_ms, kind: "diger" as const })),
  ].filter((f) => f.endMs > from);

  const freeMin = Math.round(slots.filter((x) => x.start < b.endMs).reduce((a, x) => a + (x.end - x.start), 0) / M);
  const marked = tasks.filter((t) => t.status === "todo" && !t.parent_id && t.top_date === b.date).map((t) => ({ title: t.title }));
  const top = marked.length ? marked : cap.items.slice(0, 3).map((i) => ({ title: i.title }));
  const w = insight.best[0];
  // Yeterli veri yoksa "en verimli saat" demek yanıltıcı olur
  const best = w && energy.length >= 10 ? { startHour: w.startHour, endHour: (w.startHour + w.hours) % 24 } : null;
  return morningBrief({ fixed, freeMin, top, best, capacity: { level: cap.capacity.level, messages: cap.capacity.messages }, coach: coach.sentences.map((x) => x.text) });
}

async function buildMidday(now: number, slot: 1 | 2): Promise<Brief> {
  const b = await dayBounds(now);
  const [events, outcomes, doneTasks, skipped] = await Promise.all([
    listEvents(b.startMs, b.endMs),
    listOutcomes(b.startMs, b.endMs),
    all<{ id: string }>(`SELECT t.id FROM tasks t WHERE t.status = 'done' AND t.completed_at >= ? AND t.completed_at < ? AND ${VISIBLE}`, [
      new Date(b.startMs).toISOString(),
      new Date(b.endMs).toISOString(),
    ]),
    all<{ title: string }>(
      `SELECT DISTINCT t.title FROM block_outcomes o JOIN tasks t ON t.id = o.task_id
       WHERE o.user_id = @me AND o.outcome = 'skipped' AND o.start_ms >= ? AND o.start_ms < ? AND ${VISIBLE}`,
      [b.startMs, b.endMs],
    ),
  ]);
  const blocks = events.filter((e) => e.task_id && !e.all_day && e.start_ms >= b.startMs && e.start_ms < b.endMs);
  const out = new Map(outcomes.map((o) => [o.event_id, o]));
  let behind = 0;
  let ahead = 0;
  for (const e of blocks) {
    const o = out.get(e.id);
    const planned = Math.round((e.end_ms - e.start_ms) / M);
    if (e.end_ms <= now) {
      if (!o || o.outcome === "skipped") behind += planned;
      else if (o.outcome === "partial") behind += Math.max(0, planned - (o.actual_min || Math.round(planned / 2)));
    } else if (o?.outcome === "done") ahead += Math.round((e.end_ms - Math.max(e.start_ms, now)) / M);
  }
  const done = new Set([...doneTasks.map((t) => t.id), ...outcomes.filter((o) => o.outcome === "done" && o.task_id).map((o) => o.task_id as string)]);
  const next = blocks.find((e) => e.start_ms > now && !out.has(e.id));
  return middayBrief({
    slot,
    doneCount: done.size,
    plannedCount: blocks.length,
    behindMin: behind,
    aheadMin: ahead,
    moved: skipped.map((r) => r.title),
    next: next ? { title: next.title, startMs: next.start_ms } : null,
  });
}

async function buildEvening(now: number, date?: string): Promise<Brief> {
  const b = await dayBounds(now);
  const day = date ?? b.date;
  const tz = tzOffsetMin();
  const [closing, recs, cap, plan] = await Promise.all([
    closingFor(day),
    analysisRecords(now - 22 * 864e5),
    dayCapacityFor(1),
    get<{ planned_at: string | null }>("SELECT planned_at FROM daily_plans WHERE user_id = @me AND date = ?", [ymd(addDays(parseYmd(day), 1))]),
  ]);
  const today = dayKey(now, tz);
  const weeks = groupWeeks(plannedVsActual(recs, today, 21, tz));
  const thisStart = addDaysKey(today, -weekdayIndex(today));
  const cur = weeks.find((w) => w.weekStart === thisStart);
  const last = weeks.find((w) => w.weekStart === addDaysKey(thisStart, -7));
  const trend = cur ? { thisRate: completionRate(cur), lastRate: last ? completionRate(last) : null, thisDone: cur.done, lastDone: last?.done ?? 0 } : null;
  const note = learningNote(await twinEstimates(), Boolean(plan?.planned_at));
  return eveningBrief({
    note,
    done: closing.done.map((t) => t.title),
    carried: closing.carried.map((t) => ({ title: t.title, postponed: t.postponed })),
    trend,
    tomorrow: {
      planned: Boolean(plan?.planned_at),
      taskCount: cap.items.length,
      plannedMin: cap.capacity.plannedMin,
      overloaded: cap.capacity.level !== "ok",
    },
  });
}

export const buildBrief = (key: BriefKey, now = Date.now(), date?: string): Promise<Brief> =>
  key === "sabah" ? buildMorning(now) : key === "aksam" ? buildEvening(now, date) : buildMidday(now, key === "gunici1" ? 1 : 2);

/** Özeti üretir ve kaydeder (aynı gün ve tür için üzerine yazar). */
export async function generateBrief(key: BriefKey, now = Date.now(), date?: string): Promise<StoredBrief> {
  const b = await dayBounds(now);
  const day = date ?? b.date;
  const brief = await buildBrief(key, now, date);
  await run(
    `INSERT INTO briefs (user_id, date, kind, content, created_ms) VALUES (@me, ?, ?, ?, ?)
     ON CONFLICT (user_id, date, kind) DO UPDATE SET content = excluded.content, created_ms = excluded.created_ms`,
    [day, key, JSON.stringify(brief), now],
  );
  return { ...brief, date: day, createdMs: now, key };
}

type Row = { date: string; kind: string; content: string; created_ms: number };
const parse = (r: Row): StoredBrief => ({ ...(JSON.parse(r.content) as Brief), date: r.date, createdMs: Number(r.created_ms), key: r.kind });

export async function getBrief(key: BriefKey, date: string): Promise<StoredBrief | null> {
  const r = await get<Row>("SELECT date, kind, content, created_ms FROM briefs WHERE user_id = @me AND date = ? AND kind = ?", [date, key]);
  return r ? parse(r) : null;
}

/**
 * Bugün kartındaki son özet. Güne başla'ya basıldıysa ve sabah özeti henüz yoksa hemen üretilir
 * (bildirim ayrıca 5 dakikalık zamanlayıcıdan gider).
 */
export async function latestBrief(now = Date.now()): Promise<StoredBrief | null> {
  const b = await dayBounds(now);
  if (b.state && b.state.startMs <= now && !(await getBrief("sabah", b.date))) await generateBrief("sabah", now).catch((e) => console.error("[özet]", e));
  const r = await get<Row>("SELECT date, kind, content, created_ms FROM briefs WHERE user_id = @me AND date = ? ORDER BY created_ms DESC LIMIT 1", [b.date]);
  return r ? parse(r) : null;
}

