import { all, get, me, nowIso, parseYmd, run, uid, ymd } from "./db";
import { deleteEvent, dropFutureBlocksAll } from "./events";
import { TIME_PREFS, type Task, type TimePref } from "./types";
import { listUsers } from "./users";
import { ASSIGNED_TO_ME, VISIBLE } from "./visibility";

export { ASSIGNED_TO_ME, VISIBLE };

export type TaskInput = Partial<
  Pick<
    Task,
    | "title"
    | "notes"
    | "priority"
    | "due"
    | "duration_min"
    | "status"
    | "repeat"
    | "project_id"
    | "parent_id"
    | "planned_date"
    | "top_date"
    | "chunk_min"
    | "time_pref"
    | "assignee"
    | "energy"
  >
>;

/**
 * "Bugün yapacağım" (planned) ve "günün en önemli 3 işi" (top) işaretleri kişiye özeldir: task_day tablosunda durur.
 * SELECT bu kullanıcının işaretlerini my_planned / my_top olarak getirir; withDays bunları planned_date / top_date'e çevirir.
 */
export const MY_DAYS = `(SELECT d.date FROM task_day d WHERE d.task_id = t.id AND d.user_id = @me AND d.kind = 'planned') AS my_planned,
    (SELECT d.date FROM task_day d WHERE d.task_id = t.id AND d.user_id = @me AND d.kind = 'top') AS my_top`;

export function withDays<T extends object>(rows: T[]): (T & { planned_date: string | null; top_date: string | null })[] {
  return rows.map((r) => {
    const { my_planned, my_top, ...rest } = r as T & { my_planned?: string | null; my_top?: string | null };
    return { ...(rest as T), planned_date: my_planned ?? null, top_date: my_top ?? null };
  });
}

/** Kullanıcının bir göreve koyduğu gün işaretini ayarlar; date boşsa kaldırır. */
async function setDay(taskId: string, kind: "planned" | "top", date: string | null | undefined) {
  if (!date) {
    await run("DELETE FROM task_day WHERE user_id = @me AND task_id = ? AND kind = ?", [taskId, kind]);
    return;
  }
  await run(
    `INSERT INTO task_day (user_id, task_id, date, kind) VALUES (@me, ?, ?, ?)
     ON CONFLICT (user_id, task_id, kind) DO UPDATE SET date = excluded.date`,
    [taskId, date, kind],
  );
}

/**
 * event_* alanları görevin bir sonraki (yoksa son) zaman bloğunu gösterir;
 * scheduled_min ise takvimde bu göreve ayrılmış toplam süredir (parçalı işlerde birden çok blok).
 */
const NOW_MS = `(EXTRACT(EPOCH FROM now()) * 1000)::bigint`;
const SELECT = `SELECT t.*, e.start AS event_start, e."end" AS event_end, e.all_day AS event_all_day,
    (SELECT (COALESCE(SUM(b.end_ms - b.start_ms), 0) / 60000)::int FROM events b WHERE b.task_id = t.id AND b.deleted = 0 AND b.user_id = @me) AS scheduled_min,
    ${MY_DAYS}
  FROM tasks t
  LEFT JOIN LATERAL (
    SELECT b.start, b."end", b.all_day FROM events b
    WHERE b.task_id = t.id AND b.deleted = 0 AND b.user_id = @me
    ORDER BY (b.end_ms < ${NOW_MS}), CASE WHEN b.end_ms < ${NOW_MS} THEN -b.start_ms ELSE b.start_ms END
    LIMIT 1
  ) e ON true`;

export async function listTasks(): Promise<Task[]> {
  return withDays(
    await all<Task>(
      `${SELECT} WHERE ${VISIBLE} ORDER BY t.status DESC, CASE WHEN t.due IS NULL THEN 1 ELSE 0 END, t.due, t.priority, t.created_at`,
    ),
  );
}

export async function getTask(id: string) {
  return withDays(await all<Task>(`${SELECT} WHERE t.id = ? AND ${VISIBLE}`, [id]))[0];
}

const clampPriority = (p: unknown) => Math.min(4, Math.max(1, Number(p) || 4));
const cleanChunk = (v: unknown) => {
  const n = Math.round(Number(v));
  return n >= 15 ? Math.min(240, n) : null;
};
const cleanPref = (v: unknown): TimePref | null => (typeof v === "string" && v in TIME_PREFS ? (v as TimePref) : null);

/** Atama: boş (oluşturan), "ikimiz" ya da var olan bir kullanıcı. */
async function cleanAssignee(v: unknown): Promise<string | null> {
  if (v === "ikimiz") return "ikimiz";
  if (typeof v !== "string" || !v) return null;
  return (await listUsers()).some((u) => u.id === v) ? v : null;
}

/** Proje yalnızca kendi projesi ya da ortak proje ise kullanılabilir. */
async function assertProject(projectId: string | null | undefined) {
  if (!projectId) return;
  if (!(await get("SELECT 1 FROM projects WHERE id = ? AND (user_id = @me OR shared = 1)", [projectId]))) {
    throw new Error("Proje bulunamadı");
  }
}

/**
 * Özel (ortak olmayan) bir projedeki görevi yalnızca projenin sahibi görür. Görevi görmesi gereken herkes
 * (oluşturan ve atanan) projenin sahibi değilse görev onlardan saklanmış olur; buna izin verilmez.
 */
async function assertProjectVisibleToAll(projectId: string | null | undefined, creator: string, assignee: string | null) {
  if (!projectId) return;
  const p = await get<{ user_id: string; shared: number }>("SELECT user_id, shared FROM projects WHERE id = ?", [projectId]);
  if (!p || Number(p.shared) === 1) return;
  const viewers = new Set([creator]);
  if (assignee === "ikimiz") for (const u of await listUsers()) viewers.add(u.id);
  else if (assignee) viewers.add(assignee);
  if ([...viewers].some((v) => v !== p.user_id)) {
    throw new Error("Bu görev ortak ya da başkasına atanmış; yalnızca bir kişinin görebildiği özel projeye taşınamaz. Projeyi ortak yap ya da görevi atamadan çıkar.");
  }
}

/** Görev kimliği (ör. üst görev) yalnızca kullanıcının görebildiği bir göreye ait olabilir. */
async function assertVisibleTask(taskId: string | null | undefined) {
  if (taskId && !(await getTask(taskId))) throw new Error("Üst görev bulunamadı");
}

export async function createTask(input: TaskInput): Promise<Task> {
  const id = uid();
  await assertProject(input.project_id);
  await assertVisibleTask(input.parent_id);
  const assignee = await cleanAssignee(input.assignee);
  await assertProjectVisibleToAll(input.project_id, me(), assignee);
  await run(
    `INSERT INTO tasks (id, user_id, assignee, title, notes, priority, due, duration_min, status, repeat, project_id, parent_id,
       chunk_min, time_pref, energy, created_at)
     VALUES (@id, @me, @assignee, @title, @notes, @priority, @due, @duration_min, 'todo', @repeat, @project_id, @parent_id,
       @chunk_min, @time_pref, @energy, @created_at)`,
    {
      id,
      assignee,
      title: input.title?.trim() || "Yeni görev",
      notes: input.notes ?? "",
      priority: clampPriority(input.priority),
      due: input.due || null,
      duration_min: Math.max(5, Number(input.duration_min) || 30),
      repeat: input.repeat || null,
      project_id: input.project_id || null,
      parent_id: input.parent_id || null,
      chunk_min: cleanChunk(input.chunk_min),
      time_pref: cleanPref(input.time_pref),
      energy: input.energy === "derin" || input.energy === "hafif" ? input.energy : null,
      created_at: nowIso(),
    },
  );
  if (input.planned_date) await setDay(id, "planned", input.planned_date);
  if (input.top_date) await setDay(id, "top", input.top_date);
  return (await getTask(id))!;
}

function nextDue(due: string | null, repeat: string) {
  const d = due ? parseYmd(due) : new Date();
  const today = ymd(new Date());
  // Geçmişte kalan tekrarlar için bugüne ya da sonrasına kadar ilerle.
  do {
    if (repeat === "daily") d.setDate(d.getDate() + 1);
    else if (repeat === "weekly") d.setDate(d.getDate() + 7);
    else d.setMonth(d.getMonth() + 1);
  } while (ymd(d) < today);
  return ymd(d);
}

/** Görevin henüz başlamamış zaman bloklarını kaldırır: varsayılan yalnızca kullanıcının kendi blokları. */
export async function dropFutureBlocks(taskId: string) {
  if (!(await getTask(taskId))) throw new Error("Görev bulunamadı");
  const future = await all<{ id: string }>(
    "SELECT id FROM events WHERE task_id = ? AND deleted = 0 AND start_ms > ? AND user_id = @me",
    [taskId, Date.now()],
  );
  for (const e of future) await deleteEvent(e.id).catch(() => {});
}

export async function updateTask(id: string, patch: TaskInput): Promise<Task> {
  const cur = await getTask(id);
  if (!cur) throw new Error("Görev bulunamadı");
  await assertProject(patch.project_id);
  const next = { ...cur, ...patch };
  const assignee = patch.assignee !== undefined ? await cleanAssignee(patch.assignee) : cur.assignee;
  if ((patch.project_id !== undefined && (patch.project_id || null) !== cur.project_id) || assignee !== cur.assignee) {
    await assertProjectVisibleToAll(next.project_id || null, cur.user_id, assignee);
  }
  let completedAt = cur.completed_at;
  if (patch.status && patch.status !== cur.status) {
    completedAt = patch.status === "done" ? nowIso() : null;
  }
  await run(
    `UPDATE tasks SET title=@title, notes=@notes, priority=@priority, due=@due, duration_min=@duration_min,
      status=@status, repeat=@repeat, project_id=@project_id,
      chunk_min=@chunk_min, time_pref=@time_pref, assignee=@assignee, completed_at=@completed_at WHERE id=@id`,
    {
      id,
      assignee,
      title: next.title?.trim() || cur.title,
      notes: next.notes ?? "",
      priority: clampPriority(next.priority),
      due: next.due || null,
      duration_min: Math.max(5, Number(next.duration_min) || 30),
      status: next.status === "done" ? "done" : "todo",
      repeat: next.repeat || null,
      project_id: next.project_id || null,
      chunk_min: cleanChunk(next.chunk_min),
      time_pref: cleanPref(next.time_pref),
      completed_at: completedAt,
    },
  );
  if (patch.planned_date !== undefined) await setDay(id, "planned", patch.planned_date);
  if (patch.top_date !== undefined) await setDay(id, "top", patch.top_date);
  if (patch.status === "done" && cur.status !== "done") {
    // Erken bitirildiyse gelecekteki parçaları herkesin takviminden kaldır; zaman geri kazanılsın.
    await dropFutureBlocksAll([id]);
    // Tekrarlayan görev tamamlandığında bir sonrakini oluştur.
    if (cur.repeat) {
      await createTask({
        title: cur.title,
        notes: cur.notes,
        priority: cur.priority,
        duration_min: cur.duration_min,
        repeat: cur.repeat,
        project_id: cur.project_id,
        chunk_min: cur.chunk_min,
        time_pref: cur.time_pref,
        // Atanmamış görev "oluşturan"a aittir; tamamlayan başkası olsa da sonraki iş aynı kişiye kalsın.
        assignee: cur.assignee ?? cur.user_id,
        due: nextDue(cur.due, cur.repeat),
      });
    }
  }
  return (await getTask(id))!;
}

export async function deleteTask(id: string) {
  if (!(await getTask(id))) return;
  const subs = await all<{ id: string }>("SELECT id FROM tasks WHERE parent_id = ?", [id]);
  const ids = [id, ...subs.map((r) => r.id)];
  // Gelecekteki zaman bloklarını da kaldır: tüm kullanıcılar için, parçalı işlerde hepsi.
  await dropFutureBlocksAll(ids);
  await run(`UPDATE focus_sessions SET task_id = NULL WHERE task_id IN (${ids.map(() => "?").join(",")})`, ids);
  await run(`UPDATE events SET task_id = NULL WHERE task_id IN (${ids.map(() => "?").join(",")})`, ids);
  await run(`DELETE FROM tasks WHERE id IN (${ids.map(() => "?").join(",")})`, ids);
}
