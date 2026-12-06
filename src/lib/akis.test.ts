/** Veritabanına bağlı akışlar: geçici klasörde açılan boş PGlite ve sabit saatle. */
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
import os from "node:os";
import path from "node:path";

register(new URL("../test/cozumle.mjs", import.meta.url));
process.env.DATABASE_URL = "";
process.env.APP_TIMEZONE = "Europe/Istanbul";
process.env.TZ = "Europe/Istanbul";

const eski = process.cwd();
const klasor = fs.mkdtempSync(path.join(os.tmpdir(), "planlayici-test-"));
// Pazartesi sabahı
const NOW = new Date("2026-12-07T08:00:00+03:00").getTime();
const H = 3_600_000;

let db: any, projects: any, outcomes: any, sessions: any, events: any, tasks: any, scheduler: any, settings: any, enerji: any, push: any;
const ben = <T>(fn: () => Promise<T>) => db.runAs("owner", fn) as Promise<T>;

before(async () => {
  process.chdir(klasor);
  mock.timers.enable({ apis: ["Date"], now: NOW });
  const yukle = (m: string) => import(`./${m}.ts`);
  [db, projects, outcomes, sessions, events, tasks, scheduler, settings, enerji, push] = await Promise.all(
    ["db", "projects", "outcomes", "sessions", "events", "tasks", "scheduler", "settings", "enerji", "push"].map(yukle),
  );
});

after(() => {
  mock.timers.reset();
  process.chdir(eski);
});

async function oturum(projectId: string, start: number) {
  const id = db.uid();
  const iso = (ms: number) => new Date(ms).toISOString();
  await db.run(
    `INSERT INTO events (id, user_id, calendar_id, title, description, start, "end", start_ms, end_ms, series_id, created_at, updated_at)
     VALUES (?, @me, 'local:plan', 'Oturum', 'hedef', ?, ?, ?, ?, ?, ?, ?)`,
    [id, iso(start), iso(start + H), start, start + H, `oturum:${projectId}`, iso(NOW), iso(NOW)],
  );
  return id;
}
const hafta = async (id: string) => (await projects.listProjectStats()).find((p: any) => p.id === id);

test("biten hedef oturumu yanıtlanmadan yapılmış sayılmaz; Bitti / Yarım / Yapmadım ilerlemeyi belirler", () =>
  ben(async () => {
    const p = await projects.createProject({ name: "Tez", weekly_hours: 4 });
    // Haftanın içinde, geçmişte kalan üç oturum (saat Pazartesi 08:00)
    const a = await oturum(p.id, NOW - 7 * H);
    const b = await oturum(p.id, NOW - 5 * H);
    const c = await oturum(p.id, NOW - 3 * H);
    assert.equal((await hafta(p.id)).week_done_h, 0);
    await outcomes.recordOutcome(a, "done");
    await outcomes.recordOutcome(b, "partial", 30);
    await outcomes.recordOutcome(c, "skipped");
    assert.equal((await hafta(p.id)).week_done_h, 1.5);
    assert.equal((await outcomes.recordOutcome(a, "skipped")).already, true);
    await projects.updateProject(p.id, { status: "paused" });
  }));

test("yanıtsız biten oturum için bildirim gider, yanıtlanınca gitmez", () =>
  ben(async () => {
    const id = await oturum("yok", NOW - H - 60_000);
    const once = (await push.tick(NOW)).due;
    await outcomes.recordOutcome(id, "done");
    assert.equal((await push.tick(NOW)).due, once - 1);
  }));

test("elle taşınan hedef oturumu yeniden dağıtımda yerinde kalır", () =>
  ben(async () => {
    const p = await projects.createProject({ name: "Proje", weekly_hours: 3 });
    await sessions.distributeWeek();
    const liste = () =>
      db.all("SELECT id, start_ms, end_ms, description FROM events WHERE series_id = ? AND deleted = 0 ORDER BY start_ms", [`oturum:${p.id}`]);
    const [ilk] = await liste();
    const start = Number(ilk.start_ms) + 30 * H;
    await events.updateEvent(ilk.id, { start: new Date(start).toISOString(), end: new Date(start + 45 * 60_000).toISOString() });
    await sessions.distributeWeek();
    const sonra = await liste();
    assert.equal(Number(sonra.find((e: any) => e.id === ilk.id)?.start_ms), start);
    assert.equal(sonra.length, 4);
    await projects.updateProject(p.id, { status: "paused" });
    await db.run("DELETE FROM events WHERE series_id = ?", [`oturum:${p.id}`]);
  }));

test("yorgun günde dağıtım derin oturumu öğleden önceye koymaz", () =>
  ben(async () => {
    // Önceki testlerin oturumları günlük sınırı doldurmasın
    await db.run("DELETE FROM events WHERE user_id = @me");
    await enerji.setEnergy("2026-12-07", "yorgun");
    const p = await projects.createProject({ name: "Kod", weekly_hours: 12, area: "yazilim" });
    const r = await sessions.distributeWeek({ dryRun: true });
    const bugun = r.placed.filter((x: any) => x.projectId === p.id && db.ymd(new Date(x.start)) === "2026-12-07");
    assert.ok(bugun.length > 0);
    assert.ok(bugun.every((x: any) => new Date(x.start).getHours() >= 12));
    await projects.updateProject(p.id, { status: "paused" });
  }));

test("son tarihine yetişmeyen işe gün önerilmez, seçenek gösterilir", () =>
  ben(async () => {
    const t = await tasks.createTask({ title: "Büyük iş", duration_min: 3000, due: "2026-12-08" });
    const r = await scheduler.autoPlan({ taskIds: [t.id], dryRun: true });
    const [u] = r.unplanned;
    assert.equal(u.risk, true);
    assert.equal(u.suggestedDate, undefined);
    assert.match(u.reason, /süreyi azalt ya da önceliği yükselt/);
    await tasks.deleteTask(t.id);
  }));

test("kuyruktan çıkarılan iş son tarihi değişince yeniden kuyruğa girer", () =>
  ben(async () => {
    const t = await tasks.createTask({ title: "Rapor", due: "2026-12-10", auto_queue: 1 });
    await tasks.updateTask(t.id, { auto_queue: -1 });
    assert.equal((await tasks.updateTask(t.id, { title: "Rapor 2", due: "2026-12-10" })).auto_queue, -1);
    assert.equal((await tasks.updateTask(t.id, { due: "2026-12-12" })).auto_queue, 0);
    await tasks.deleteTask(t.id);
  }));

test("ana blok bağlantısı başkasının özel görevinde değiştirilmez", () =>
  ben(async () => {
    const t = await tasks.createTask({ title: "Benim işim" });
    await db.runAs("baskasi", () => scheduler.linkEvent(t.id, "yabanci"));
    const oku = () => db.get("SELECT event_id FROM tasks WHERE id = ?", [t.id]);
    assert.equal((await oku()).event_id, null);
    await scheduler.linkEvent(t.id, "kendi");
    assert.equal((await oku()).event_id, "kendi");
  }));

test("ayarlar okunabiliyor ve test veritabanı geçici klasörde", () =>
  ben(async () => {
    assert.ok((await settings.getSettings()).workEnd);
    assert.ok(fs.existsSync(path.join(klasor, "data", "pglite")));
  }));
