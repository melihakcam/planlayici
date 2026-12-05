import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { restoreStatements, type TaskSnapshot } from "./restore.ts";

const task = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  user_id: "u2",
  title: "Rapor",
  status: "done",
  repeat: "daily",
  project_id: "p1",
  parent_id: null,
  created_at: "2026-01-01T08:00:00.000Z",
  completed_at: "2026-01-02T09:00:00.000Z",
  ...extra,
});

const snap: TaskSnapshot = {
  tasks: [task("a"), task("b", { parent_id: "a", status: "todo", completed_at: null, repeat: null })],
  days: [{ user_id: "u1", task_id: "a", date: "2026-01-02", kind: "top" }],
  users: [{ user_id: "u1", task_id: "a", postponed: 2, duration_min: 45 }],
  events: [{ id: "e1", task_id: "a" }],
  focus: [{ id: "f1", task_id: "a" }],
};

async function database() {
  const db = new PGlite();
  await db.exec(`
    CREATE TABLE tasks (id TEXT PRIMARY KEY, user_id TEXT, title TEXT, status TEXT, repeat TEXT, project_id TEXT,
      parent_id TEXT REFERENCES tasks(id) ON DELETE CASCADE, created_at TEXT, completed_at TEXT);
    CREATE TABLE task_day (user_id TEXT, task_id TEXT REFERENCES tasks(id), date TEXT, kind TEXT);
    CREATE TABLE task_user (user_id TEXT, task_id TEXT REFERENCES tasks(id), postponed INTEGER, duration_min INTEGER);
    CREATE TABLE events (id TEXT, task_id TEXT);
    CREATE TABLE focus_sessions (id TEXT, task_id TEXT);
    INSERT INTO events VALUES ('e1', NULL);
    INSERT INTO focus_sessions VALUES ('f1', NULL);
  `);
  return db;
}

async function apply(db: PGlite, stmts: ReturnType<typeof restoreStatements>) {
  await db.transaction(async (t) => {
    for (const s of stmts) {
      let i = 0;
      await t.query(s.sql.replace(/\?/g, () => `$${++i}`), s.args);
    }
  });
}

test("silinen görev aynı alanlarla geri gelir, yeni kopya oluşmaz", async () => {
  const db = await database();
  await apply(db, restoreStatements(snap, { projects: new Set(["p1"]), parents: new Set() }));
  const rows = (await db.query<Record<string, unknown>>("SELECT * FROM tasks ORDER BY id")).rows;
  assert.deepEqual(rows, snap.tasks);
  assert.deepEqual((await db.query("SELECT * FROM task_day")).rows, snap.days);
  assert.deepEqual((await db.query("SELECT * FROM task_user")).rows, snap.users);
  assert.deepEqual((await db.query("SELECT * FROM events")).rows, [{ id: "e1", task_id: "a" }]);
  assert.deepEqual((await db.query("SELECT * FROM focus_sessions")).rows, [{ id: "f1", task_id: "a" }]);

  // İkinci kez uygulanırsa tüm işlem geri alınır
  await assert.rejects(apply(db, restoreStatements(snap, { projects: new Set(["p1"]), parents: new Set() })));
  assert.equal((await db.query("SELECT * FROM task_day")).rows.length, 1);
  await db.close();
});

test("silinmiş proje ve üst görev bağlantısı boş bırakılır", () => {
  const one: TaskSnapshot = { tasks: [task("c", { parent_id: "yok" })], days: [], users: [], events: [], focus: [] };
  const [s] = restoreStatements(one, { projects: new Set(), parents: new Set() });
  assert.ok(!s.args.includes("p1"));
  assert.ok(!s.args.includes("yok"));
});
