/** Silinen görevi olduğu gibi geri yazmak için saf yardımcılar. */

type Row = Record<string, unknown>;

export type TaskSnapshot = {
  /** Silinen görev ve alt görevleri; üst görevler alt görevlerinden önce gelir */
  tasks: Row[];
  days: Row[];
  users: Row[];
  events: { id: string; task_id: string }[];
  focus: { id: string; task_id: string }[];
};

export type Stmt = { sql: string; args: unknown[] };

const insert = (table: string, row: Row): Stmt => {
  const cols = Object.keys(row);
  return {
    sql: `INSERT INTO ${table} (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
    args: cols.map((c) => row[c] ?? null),
  };
};

/**
 * Görüntüyü geri yazan ifadeler. Satırlar aynı id ve aynı alanlarla eklenir; hiçbir tamamlanma ya da tekrar
 * mantığı çalışmaz. Arada silinmiş proje ve üst görev bağlantıları boş bırakılır.
 */
export function restoreStatements(snap: TaskSnapshot, exists: { projects: Set<string>; parents: Set<string> }): Stmt[] {
  const own = new Set(snap.tasks.map((t) => String(t.id)));
  const rows = snap.tasks.map((t) => ({
    ...t,
    project_id: t.project_id && exists.projects.has(String(t.project_id)) ? t.project_id : null,
    parent_id: t.parent_id && (own.has(String(t.parent_id)) || exists.parents.has(String(t.parent_id))) ? t.parent_id : null,
  }));
  return [
    ...rows.map((r) => insert("tasks", r)),
    ...snap.days.map((r) => insert("task_day", r)),
    ...snap.users.map((r) => insert("task_user", r)),
    ...snap.events.map((e) => ({ sql: "UPDATE events SET task_id = ? WHERE id = ? AND task_id IS NULL", args: [e.task_id, e.id] })),
    ...snap.focus.map((f) => ({ sql: "UPDATE focus_sessions SET task_id = ? WHERE id = ? AND task_id IS NULL", args: [f.task_id, f.id] })),
  ];
}
