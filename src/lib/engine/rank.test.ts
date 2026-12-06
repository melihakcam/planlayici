import test from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { rankTasks, scoreTask } from "./rank.ts";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { energyProfile } from "./energy.ts";

// Yerel 11:00 (UTC+3) → 2026-12-03 Perşembe
const NOW = new Date("2026-12-03T08:00:00Z");
const ctx = { now: NOW, tzOffsetMin: 180 };

test("öncelik sıralaması", () => {
  const r = rankTasks([{ id: "a", priority: 4 }, { id: "b", priority: 1 }, { id: "c", priority: 2 }], ctx);
  assert.deepEqual(r.map((x) => x.task.id), ["b", "c", "a"]);
});

test("son tarih yakınlığı: gecikmiş > bugün > yarın > uzak", () => {
  const r = rankTasks(
    [
      { id: "uzak", due: "2026-12-30" },
      { id: "yarin", due: "2026-12-04" },
      { id: "bugun", due: "2026-12-03" },
      { id: "gecmis", due: "2026-12-01" },
    ],
    ctx,
  );
  assert.deepEqual(r.map((x) => x.task.id), ["gecmis", "bugun", "yarin", "uzak"]);
  assert.match(r[0].reasons.join(" "), /2 gün önce geçti/);
  assert.ok(r[1].reasons.includes("Bugün son gün"));
});

test("gün sınırı yerel saate göre: UTC 22:00 = ertesi gün yerel 01:00", () => {
  const late = { now: new Date("2026-12-02T22:00:00Z"), tzOffsetMin: 180 };
  const s = scoreTask({ due: "2026-12-03" }, late);
  assert.ok(s.reasons.includes("Bugün son gün"));
});

test("enerji uyumu: verimli saatte derin iş öne geçer", () => {
  const profile = new Array(24).fill(0.5);
  profile[11] = 0.95;
  const r = rankTasks([{ id: "hafif", energy: "hafif" }, { id: "derin", energy: "derin" }], { ...ctx, profile });
  assert.equal(r[0].task.id, "derin");
  assert.ok(r[0].reasons.some((x) => x.includes("verimli")));
});

test("düşük enerjide hafif iş öne geçer ve derin için uyarı çıkar", () => {
  const profile = new Array(24).fill(0.5);
  profile[11] = 0.1;
  const r = rankTasks([{ id: "derin", energy: "derin" }, { id: "hafif", energy: "hafif" }], { ...ctx, profile });
  assert.equal(r[0].task.id, "hafif");
  assert.ok(r[1].reasons.some((x) => x.includes("enerjin düşük")));
});

test("erteleme: 3 ve üzerinde küçültme önerisi", () => {
  const a = scoreTask({ postponed: 2 }, ctx);
  const b = scoreTask({ postponed: 3 }, ctx);
  assert.equal(a.suggestShrink, false);
  assert.equal(b.suggestShrink, true);
  assert.ok(b.reasons.some((x) => x.includes("küçültmeyi")));
});

test("proje hedef açığı skoru artırır", () => {
  const a = scoreTask({ projectGap: 0 }, ctx);
  const b = scoreTask({ projectGap: 0.8 }, ctx);
  assert.ok(b.score > a.score);
  assert.ok(b.reasons.some((x) => x.includes("haftalık hedef")));
});

test("eşit skorda girdi sırası korunur; boş liste boş döner", () => {
  const r = rankTasks([{ id: 1 }, { id: 2 }, { id: 3 }], ctx);
  assert.deepEqual(r.map((x) => x.task.id), [1, 2, 3]);
  assert.deepEqual(rankTasks([], ctx), []);
});

test("günün en önemli 3 işi ve bugüne ayrılan iş öne geçer", () => {
  const r = rankTasks([{ id: "normal" }, { id: "top", top: true }, { id: "bugun", plannedToday: true }], ctx);
  assert.deepEqual(r.map((x) => x.task.id), ["top", "bugun", "normal"]);
  assert.ok(r[0].reasons.includes("Günün en önemli 3 işinden"));
  assert.ok(r[1].reasons.includes("Bugüne ayrılmış"));
});

test("bozuk tarih ve eksik alanlar patlamaz", () => {
  const s = scoreTask({ due: "yarın", priority: 9, projectGap: 5, postponed: -2 }, ctx);
  assert.ok(Number.isFinite(s.score));
});

test("gerçek profil ile birlikte çalışır", () => {
  const profile = energyProfile([], { dayStartHour: 8, tzOffsetMin: 180 });
  const r = rankTasks([{ id: 1, energy: "derin", title: "Rapor" }], { ...ctx, profile });
  assert.equal(r[0].task.title, "Rapor");
});

test("gecikmiş iş öncelikli ve en önemli işlerin de üstündedir", () => {
  const r = rankTasks([{ id: "onemli", priority: 1, top: true, plannedToday: true, due: "2026-12-03" }, { id: "gecmis", priority: 4, due: "2026-12-02" }], ctx);
  assert.equal(r[0].task.id, "gecmis");
});
