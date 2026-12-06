import { addDays, all, batch, nowIso, parseYmd, uid, ymd } from "./db";
import { energyBetween } from "./enerji";
import { HEDEF_NOTU } from "./engine/oturum";
import { distributeGoals, suggestDaySessions, GOAL_SESSION_MIN } from "./engine/goals";
import { listEvents } from "./events";
import { getInsight } from "./insight";
import { freeSlots } from "./scheduler";
import { getSettings } from "./settings";
import { listProjectStats, weekRange } from "./projects";

/** Planla ekranı: haftalık proje hedefleri ve günün boş saatlerine 45 dakikalık oturum yerleştirme. */
export const SESSION_MIN = GOAL_SESSION_MIN;
export const BREAK_MIN = 10;
const PLAN_CAL = "local:plan";
const M = 60_000;
const DAY = 86_400_000;

export type Window = { start: string; end: string };
export type PlanItem = { projectId: string; sessions: number };
export type PlacedSession = { projectId: string; title: string; color: string; start: string; end: string };

/** Varsayılan boş saatler: hafta içi akşam, hafta sonu gündüz (ekranda her seferinde değiştirilebilir). */
export function defaultWindows(date: string): Window[] {
  const wd = parseYmd(date).getDay();
  return wd >= 1 && wd <= 5 ? [{ start: "18:00", end: "22:00" }] : [{ start: "10:00", end: "22:00" }];
}

/** "22:30"–"00:30" gibi gece yarısını geçen aralıkları da milisaniyeye çevirir. */
function windowMs(date: string, w: Window) {
  const [sh, sm] = w.start.split(":").map(Number);
  const [eh, em] = w.end.split(":").map(Number);
  const s = parseYmd(date);
  s.setHours(sh, sm, 0, 0);
  const e = parseYmd(date);
  e.setHours(eh, em, 0, 0);
  if (e <= s) e.setDate(e.getDate() + 1);
  return { start: s.getTime(), end: e.getTime() };
}

/** Bir günün oturumları: o gün 00:00'dan ertesi gün 06:00'ya kadar başlayanlar (gece oturumları dahil). */
function dayRange(date: string) {
  const s = parseYmd(date);
  return { from: s.getTime(), to: addDays(s, 1).getTime() + 6 * 3_600_000 };
}

export async function getPlanData(date: string) {
  const { start, end } = await weekRange(parseYmd(date));
  const week = ymd(start);
  const { from, to } = dayRange(date);
  const [projects, chosen, placed, today] = await Promise.all([
    all<{ id: string; name: string; color: string; area: string }>(
      "SELECT id, name, color, area FROM projects WHERE status = 'active' AND (user_id = @me OR shared = 1) ORDER BY created_at",
    ),
    all<{ project_id: string; sessions: number }>("SELECT project_id, sessions FROM week_projects WHERE week = ? AND user_id = @me", [week]),
    all<{ series_id: string; n: number }>(
      `SELECT series_id, COUNT(*)::int AS n FROM events
       WHERE user_id = @me AND deleted = 0 AND series_id LIKE 'oturum:%' AND start_ms >= ? AND start_ms < ? GROUP BY series_id`,
      [start.getTime(), end.getTime()],
    ),
    all<{ id: string; title: string; start: string; end: string; series_id: string }>(
      `SELECT id, title, start, "end", series_id FROM events
       WHERE user_id = @me AND deleted = 0 AND series_id LIKE 'oturum:%' AND start_ms >= ? AND start_ms < ? ORDER BY start_ms`,
      [from, to],
    ),
  ]);
  const goal = new Map(chosen.map((c) => [c.project_id, c.sessions]));
  const done = new Map(placed.map((p) => [p.series_id.slice(7), p.n]));
  const stats = new Map((await listProjectStats(parseYmd(date))).map((p) => [p.id, p]));
  const daysLeft = Math.max(1, Math.round((end.getTime() - parseYmd(date).getTime()) / DAY));
  const suggested = new Map(
    suggestDaySessions(
      projects.map((p) => {
        const st = stats.get(p.id);
        const covered = ((st?.week_done_h ?? 0) + (st?.week_planned_h ?? 0)) * 60;
        return { id: p.id, area: p.area, weeklyHours: st?.weekly_hours ?? 0, placedSessions: Math.floor(covered / SESSION_MIN) };
      }),
      daysLeft,
    ).map((x) => [x.projectId, x.sessions]),
  );
  return {
    week,
    date,
    sessionMin: SESSION_MIN,
    breakMin: BREAK_MIN,
    defaultWindows: defaultWindows(date),
    projects: projects.map((p) => {
      const st = stats.get(p.id);
      const goalHours = st?.weekly_hours ?? 0;
      return {
        ...p,
        selected: goal.has(p.id) || goalHours > 0,
        weekSessions: goal.get(p.id) ?? Math.ceil((goalHours * 60) / SESSION_MIN),
        placed: done.get(p.id) ?? 0,
        goalHours,
        doneHours: st?.week_done_h ?? 0,
        plannedHours: st?.week_planned_h ?? 0,
        suggested: suggested.get(p.id) ?? 0,
      };
    }),
    daySessions: today.map((e) => ({ id: e.id, title: e.title, start: e.start, end: e.end, projectId: e.series_id.slice(7) })),
  };
}

export async function saveWeek(date: string, items: PlanItem[]) {
  const week = ymd((await weekRange(parseYmd(date))).start);
  await batch([
    { sql: "DELETE FROM week_projects WHERE week = ? AND user_id = @me", args: [week] },
    ...items
      .filter((i) => i.sessions > 0)
      .map((i) => ({
        sql: "INSERT INTO week_projects (user_id, week, project_id, sessions) VALUES (@me, ?, ?, ?)",
        args: [week, i.projectId, Math.min(40, Math.round(i.sessions))],
      })),
  ]);
}

/**
 * Seçilen oturumları günün boş aralıklarına sırayla yerleştirir (projeler dönüşümlü, aralarda mola).
 * Takvimdeki diğer etkinliklerle çakışmaz. dryRun değilse o günün eski oturumlarını silip yenilerini yazar.
 */
export async function planDay(date: string, windows: Window[], items: PlanItem[], dryRun: boolean) {
  const { from, to } = dayRange(date);
  const projects = await all<{ id: string; name: string; color: string }>("SELECT id, name, color FROM projects WHERE user_id = @me OR shared = 1");
  const byId = new Map(projects.map((p) => [p.id, p]));
  const busy = await all<{ start_ms: number; end_ms: number }>(
    `SELECT e.start_ms, e.end_ms FROM events e JOIN calendars c ON c.id = e.calendar_id AND c.user_id = e.user_id
     WHERE e.user_id = @me AND e.deleted = 0 AND e.all_day = 0 AND c.selected = 1 AND (e.series_id IS NULL OR e.series_id NOT LIKE 'oturum:%')
       AND e.start_ms < ? AND e.end_ms > ?`,
    [to + 86_400_000, from],
  );

  // Projeleri dönüşümlü sırala: A, B, A, B, A…
  const left = items.filter((i) => i.sessions > 0 && byId.has(i.projectId)).map((i) => ({ ...i }));
  const queue: string[] = [];
  while (left.some((i) => i.sessions > 0)) {
    for (const i of left) {
      if (i.sessions > 0) {
        queue.push(i.projectId);
        i.sessions--;
      }
    }
  }

  // Bugünse geçmiş saatlere koyma (5 dakikaya yuvarla)
  const now = Math.ceil(Date.now() / (5 * M)) * 5 * M;
  const placed: PlacedSession[] = [];
  const ranges = windows.map((w) => windowMs(date, w)).sort((a, b) => a.start - b.start);
  let qi = 0;
  for (const r of ranges) {
    let t = Math.max(r.start, now);
    while (qi < queue.length && t + SESSION_MIN * M <= r.end) {
      const clash = busy.find((b) => b.start_ms < t + SESSION_MIN * M && b.end_ms > t);
      if (clash) {
        t = clash.end_ms;
        continue;
      }
      const p = byId.get(queue[qi++])!;
      placed.push({
        projectId: p.id,
        title: p.name,
        color: p.color,
        start: new Date(t).toISOString(),
        end: new Date(t + SESSION_MIN * M).toISOString(),
      });
      t += (SESSION_MIN + BREAK_MIN) * M;
    }
  }
  const unplaced = queue.slice(qi).map((id) => byId.get(id)!.name);

  if (!dryRun) {
    const ts = nowIso();
    await batch([
      {
        sql: "DELETE FROM events WHERE user_id = @me AND calendar_id = ? AND series_id LIKE 'oturum:%' AND start_ms >= ? AND start_ms < ?",
        args: [PLAN_CAL, from, to],
      },
      ...placed.map((s) => ({
        sql: `INSERT INTO events (user_id, id, calendar_id, title, start, "end", start_ms, end_ms, series_id, dirty, created_at, updated_at)
              VALUES (@me, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        args: [uid(), PLAN_CAL, s.title, s.start, s.end, Date.parse(s.start), Date.parse(s.end), `oturum:${s.projectId}`, ts, ts],
      })),
      {
        sql: `INSERT INTO daily_plans (user_id, date, planned_at) VALUES (@me, ?, ?)
              ON CONFLICT (user_id, date) DO UPDATE SET planned_at = EXCLUDED.planned_at`,
        args: [date, ts],
      },
    ]);
  }
  return { placed, unplaced };
}

/**
 * Haftalık saat hedeflerinin kalanını haftanın kalan günlerine dağıtır. Daha önce dağıtılmış, henüz başlamamış
 * oturumlar yenileriyle değişir; elle yerleştirilenler ve görev blokları olduğu gibi kalır.
 */
export async function distributeWeek(opts: { dryRun?: boolean } = {}) {
  const now = Date.now();
  const { end } = await weekRange(new Date(now));
  const old = await all<{ id: string; project_id: string; start_ms: number; end_ms: number }>(
    `SELECT id, substr(series_id, 8) AS project_id, start_ms, end_ms FROM events
     WHERE user_id = @me AND deleted = 0 AND series_id LIKE 'oturum:%' AND description = ? AND start_ms > ? AND start_ms < ?`,
    [HEDEF_NOTU, now, end.getTime()],
  );
  const ids = old.map((e) => e.id);
  const days = Math.max(1, Math.ceil((end.getTime() - now) / DAY));
  const [stats, slots, events, insight, s, energy] = await Promise.all([
    listProjectStats(),
    freeSlots(now, days, ids),
    listEvents(now - DAY, end.getTime()),
    getInsight(),
    getSettings(),
    energyBetween(now, end.getTime()),
  ]);
  const active = stats.filter((p) => p.status === "active" && p.weekly_hours > 0);
  const needs = active.map((p) => {
    const replaced = old.filter((e) => e.project_id === p.id).reduce((a, e) => a + (Number(e.end_ms) - Number(e.start_ms)) / M, 0);
    const covered = (p.week_done_h + p.week_planned_h) * 60 - replaced;
    return { id: p.id, area: p.area, minutes: Math.max(0, Math.round(p.weekly_hours * 60 - covered)) };
  });
  const r = distributeGoals({
    needs,
    slots: slots.filter((x) => x.start < end.getTime()),
    best: insight.best,
    energy,
    blocks: events
      .filter((e) => !e.all_day && !ids.includes(e.id) && (e.task_id || e.series_id?.startsWith("oturum:")))
      .map((e) => ({ start: e.start_ms, end: e.end_ms })),
    bufferMs: Math.max(s.bufferMin, BREAK_MIN) * M,
    longBreakMs: s.longBreakMin * M,
    dailyMaxMs: (s.dailyMaxMinutes || 0) * M,
  });
  const byId = new Map(active.map((p) => [p.id, p]));
  const placed: PlacedSession[] = r.placed.map((x) => ({
    projectId: x.projectId,
    title: byId.get(x.projectId)!.name,
    color: byId.get(x.projectId)!.color,
    start: new Date(x.start).toISOString(),
    end: new Date(x.end).toISOString(),
  }));
  const unplaced = r.unplaced.map((u) => ({ title: byId.get(u.projectId)!.name, sessions: u.sessions }));

  // gap: dağıtım, takvimde duran hedef oturumlarından fazlasını koyabiliyor (açık var)
  const gap = placed.length - ids.length;
  if (!opts.dryRun && (ids.length || placed.length)) {
    const ts = nowIso();
    await batch([
      ...ids.map((id) => ({ sql: "DELETE FROM events WHERE user_id = @me AND id = ?", args: [id] })),
      ...placed.map((x) => ({
        sql: `INSERT INTO events (user_id, id, calendar_id, title, description, start, "end", start_ms, end_ms, series_id, dirty, created_at, updated_at)
              VALUES (@me, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        args: [uid(), PLAN_CAL, x.title, HEDEF_NOTU, x.start, x.end, Date.parse(x.start), Date.parse(x.end), `oturum:${x.projectId}`, ts, ts],
      })),
    ]);
  }
  return { placed, unplaced, gap };
}
