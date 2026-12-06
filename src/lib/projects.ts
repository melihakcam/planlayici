import { addDays, all, batch, get, me, nowIso, run, uid } from "./db";
import { oturumKatkisi } from "./engine/oturum";
import { VISIBLE } from "./visibility";
import { getSettings } from "./settings";
import type { Area, Project, ProjectStats } from "./types";

const AREA_KEYS: Area[] = ["yazilim", "is", "okul", "kisisel"];
const H = 3_600_000;

/** Ayarlardaki haftanın ilk gününe göre bu haftanın başlangıcı (yerel gece yarısı). */
export async function weekRange(ref = new Date()) {
  const { weekStart } = await getSettings();
  const start = new Date(ref);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() - weekStart + 7) % 7));
  return { start, end: addDays(start, 7) };
}

export async function listProjectStats(ref = new Date()): Promise<ProjectStats[]> {
  const { start, end } = await weekRange(ref);
  const now = Date.now();
  const [projects, counts, blocks, focus] = await Promise.all([
    all<Project>("SELECT * FROM projects p WHERE p.user_id = @me OR p.shared = 1 ORDER BY status, created_at"),
    all<{ project_id: string; status: string; n: number; next_due: string | null }>(
      `SELECT project_id, status, COUNT(*) AS n, MIN(due) AS next_due FROM tasks t
       WHERE project_id IS NOT NULL AND parent_id IS NULL AND ${VISIBLE} GROUP BY project_id, status`,
    ),
    all<{ project_id: string; start_ms: number; end_ms: number; oturum: number; outcome: string | null; actual_min: number | null }>(
      `SELECT t.project_id, e.start_ms, e.end_ms, 0 AS oturum, NULL::text AS outcome, NULL::int AS actual_min FROM events e JOIN tasks t ON t.id = e.task_id
       WHERE e.deleted = 0 AND e.user_id = @me AND t.project_id IS NOT NULL AND e.start_ms < ? AND e.end_ms > ?
         -- "Yapmadım" denen blok yapılmış sayılmaz; haftalık hedef açığı kalan günlere telafi edilsin.
         AND NOT EXISTS (SELECT 1 FROM block_outcomes o WHERE o.event_id = e.id AND o.user_id = @me AND o.outcome = 'skipped')
       UNION ALL
       SELECT substr(e.series_id, 8) AS project_id, e.start_ms, e.end_ms, 1 AS oturum, o.outcome, o.actual_min FROM events e
         LEFT JOIN block_outcomes o ON o.event_id = e.id AND o.user_id = @me
       WHERE e.deleted = 0 AND e.user_id = @me AND e.series_id LIKE 'oturum:%' AND e.start_ms < ? AND e.end_ms > ?`,
      [end.getTime(), start.getTime(), end.getTime(), start.getTime()],
    ),
    all<{ project_id: string; minutes: number }>(
      `SELECT t.project_id, f.minutes FROM focus_sessions f JOIN tasks t ON t.id = f.task_id
       WHERE f.user_id = @me AND t.project_id IS NOT NULL AND f.abandoned = 0 AND f.started_at >= ? AND f.started_at < ?`,
      [start.toISOString(), end.toISOString()],
    ),
  ]);

  return projects.map((p) => {
    const mine = counts.filter((c) => c.project_id === p.id);
    const open = mine.find((c) => c.status === "todo");
    let blockDone = 0;
    let planned = 0;
    for (const b of blocks.filter((b) => b.project_id === p.id)) {
      if (b.oturum) {
        const k = oturumKatkisi(
          { start: Number(b.start_ms), end: Number(b.end_ms), outcome: b.outcome, actualMin: b.actual_min },
          now,
          start.getTime(),
          end.getTime(),
        );
        blockDone += k.done;
        planned += k.planned;
        continue;
      }
      const s = Math.max(b.start_ms, start.getTime());
      const e = Math.min(b.end_ms, end.getTime());
      blockDone += Math.max(0, Math.min(e, now) - s);
      planned += Math.max(0, e - Math.max(s, now));
    }
    const focusMs = focus.filter((f) => f.project_id === p.id).reduce((a, f) => a + f.minutes * 60_000, 0);
    // Odak oturumları genelde zaman bloklarının içinde yapılır; çift saymamak için büyüğünü al.
    const doneMs = Math.max(blockDone, focusMs);
    return {
      ...p,
      weekly_hours: Number(p.weekly_hours) || 0,
      open_tasks: open?.n ?? 0,
      done_tasks: mine.find((c) => c.status === "done")?.n ?? 0,
      next_due: open?.next_due ?? null,
      week_done_h: Math.round((doneMs / H) * 10) / 10,
      week_planned_h: Math.round((planned / H) * 10) / 10,
    };
  });
}

export type ProjectInput = Partial<Pick<Project, "name" | "color" | "area" | "status" | "deadline" | "weekly_hours" | "notes" | "shared">>;

function clean(input: ProjectInput) {
  return {
    area: AREA_KEYS.includes(input.area as Area) ? input.area : undefined,
    status: ["active", "paused", "done", "red", "fikir"].includes(input.status ?? "") ? input.status : undefined,
    weekly_hours: input.weekly_hours !== undefined ? Math.max(0, Math.min(80, Number(input.weekly_hours) || 0)) : undefined,
    shared: input.shared !== undefined ? (Number(input.shared) ? 1 : 0) : undefined,
  };
}

export async function createProject(input: ProjectInput) {
  const id = uid();
  const c = clean(input);
  await run(
    `INSERT INTO projects (id, user_id, name, color, area, status, deadline, weekly_hours, notes, shared, created_at)
     VALUES (@id, @me, @name, @color, @area, @status, @deadline, @weekly_hours, @notes, @shared, @created_at)`,
    {
      id,
      shared: c.shared ?? 0,
      name: input.name?.trim() || "Yeni proje",
      color: input.color || "#6366f1",
      area: c.area ?? "kisisel",
      status: c.status ?? "active",
      deadline: input.deadline || null,
      weekly_hours: c.weekly_hours ?? 0,
      notes: input.notes ?? "",
      created_at: nowIso(),
    },
  );
  return getProject(id);
}

export const getProject = (id: string) =>
  get<Project>("SELECT * FROM projects WHERE id = ? AND (user_id = @me OR shared = 1)", [id]);

export async function updateProject(id: string, input: ProjectInput) {
  const cur = await getProject(id);
  if (!cur) throw new Error("Proje bulunamadı");
  const c = clean(input);
  const mine = cur.user_id === me();
  // Ortak yapma/bırakma yalnızca projenin sahibinde.
  const shared = mine ? (c.shared ?? cur.shared) : cur.shared;
  await run(
    `UPDATE projects SET name=@name, color=@color, area=@area, status=@status, deadline=@deadline,
       weekly_hours=@weekly_hours, notes=@notes, shared=@shared WHERE id=@id`,
    {
      id,
      shared,
      name: input.name?.trim() || cur.name,
      color: input.color || cur.color,
      area: c.area ?? cur.area,
      status: c.status ?? cur.status,
      deadline: input.deadline !== undefined ? input.deadline || null : cur.deadline,
      weekly_hours: c.weekly_hours ?? cur.weekly_hours,
      notes: input.notes ?? cur.notes,
    },
  );
  // Ortaklıktan çıkarılan projede başkasına ait işler artık görünmez; projeden ayrılır.
  if (cur.shared && !shared) await run("UPDATE tasks SET project_id = NULL WHERE project_id = ? AND user_id <> @me", [id]);
  return getProject(id);
}

export async function deleteProject(id: string) {
  // Yalnızca sahibi silebilir.
  if (!(await get("SELECT 1 FROM projects WHERE id = ? AND user_id = @me", [id]))) throw new Error("Proje bulunamadı");
  await batch([
    { sql: "UPDATE tasks SET project_id = NULL WHERE project_id = ?", args: [id] },
    { sql: "DELETE FROM week_projects WHERE project_id = ?", args: [id] },
    { sql: "DELETE FROM projects WHERE id = ? AND user_id = @me", args: [id] },
  ]);
}
