import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { emptySnapshot, isExpired, replanLabel, snapshotChanged, undoOps, UNDO_TTL_MS, type BlockSnap } from "./undo.ts";

const snapBlock = (id: string): BlockSnap => ({
  id,
  taskId: "t1",
  title: "Rapor",
  description: "x",
  location: "",
  startMs: 1000,
  endMs: 2000,
  calendarId: "primary",
  colorId: null,
  reminderMin: 10,
});

const ctx = (over: Partial<Parameters<typeof undoOps>[1]> = {}) => ({
  liveIds: new Set<string>(),
  answeredIds: new Set<string>(),
  expiresMs: 10_000,
  now: 5_000,
  used: false,
  ...over,
});

test("24 saat sonra süresi dolar", () => {
  assert.equal(UNDO_TTL_MS, 86_400_000);
  assert.equal(isExpired(10, 9), false);
  assert.equal(isExpired(10, 10), true);
});

test("süresi dolmuş ya da kullanılmış görüntü geri alınamaz", () => {
  const s = emptySnapshot("yenidenplan", "x");
  assert.equal(undoOps(s, ctx({ now: 10_000 })).ok, false);
  assert.equal(undoOps(s, ctx({ used: true })).ok, false);
});

test("yenidenplan: eski bloklar aynı saatlerde yeniden kurulur, yeniler silinir, sayaç ve kayıtlar geri döner", () => {
  const s = emptySnapshot("yenidenplan", "X yarına kaydı");
  s.dropped = [snapBlock("old1")];
  s.created = ["new1", "new2"];
  s.outcomes = ["old1"];
  s.bumped = ["t1"];
  const r = undoOps(s, ctx({ liveIds: new Set(["new1", "new2"]) }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.deleteIds, ["new1", "new2"]);
  assert.deepEqual(r.recreate.map((b) => [b.id, b.startMs, b.endMs]), [["old1", 1000, 2000]]);
  assert.deepEqual(r.dropOutcomeEventIds, ["old1"]);
  assert.deepEqual(r.unbump, ["t1"]);
});

test("başlanmış (yanıtlanmış) yeni blok silinmez, kullanıcı elle silmiş olan atlanır", () => {
  const s = emptySnapshot("yarin", "x");
  s.created = ["a", "b", "c"];
  const r = undoOps(s, ctx({ liveIds: new Set(["a", "b"]), answeredIds: new Set(["b"]) }));
  assert.deepEqual(r.deleteIds, ["a"]);
  assert.deepEqual(r.keptIds, ["b"]);
});

test("kaydır: yalnızca hâlâ duran ve yanıtlanmamış bloklar eski saatine döner", () => {
  const s = emptySnapshot("kaydir", "x");
  s.moved = [
    { id: "a", fromStartMs: 1, fromEndMs: 2, toStartMs: 5, toEndMs: 6 },
    { id: "b", fromStartMs: 3, fromEndMs: 4, toStartMs: 7, toEndMs: 8 },
    { id: "c", fromStartMs: 3, fromEndMs: 4, toStartMs: 7, toEndMs: 8 },
  ];
  const r = undoOps(s, ctx({ liveIds: new Set(["a", "b"]), answeredIds: new Set(["b"]) }));
  assert.deepEqual(r.restoreMoves.map((m) => m.id), ["a"]);
});

test("görüntüde olmayan hiçbir etkinliğe dokunulmaz", () => {
  const s = emptySnapshot("yarin", "x");
  s.created = ["a"];
  const r = undoOps(s, ctx({ liveIds: new Set(["a", "google-toplantisi"]) }));
  assert.deepEqual(r.deleteIds, ["a"]);
  assert.deepEqual(r.restoreMoves, []);
  assert.deepEqual(r.recreate, []);
});

test("yeniden plan açıklaması: yarına kaydı / yeniden planlandı", () => {
  assert.equal(replanLabel(["Rapor"], [1]), "Rapor yarına kaydı");
  assert.equal(replanLabel(["Rapor", "Kod", "Rapor"], [1, 1]), "Rapor ve Kod yarına kaydı");
  assert.equal(replanLabel(["A", "B", "C"], [0, 1]), "A, B +1 yeniden planlandı");
  assert.equal(replanLabel(["A"], [2, 3]), "A sonraki günlere kaydı");
  assert.equal(replanLabel(["A"], []), "A yeniden planlandı");
});

test("boş anlık görüntü değişiklik sayılmaz, herhangi bir iz varsa sayılır", () => {
  const s = emptySnapshot("yenidenplan", "x");
  assert.equal(snapshotChanged(s), false);
  s.created.push("e1");
  assert.equal(snapshotChanged(s), true);
  const t = emptySnapshot("yenidenplan", "x");
  t.bumped.push("g1");
  assert.equal(snapshotChanged(t), true);
});
