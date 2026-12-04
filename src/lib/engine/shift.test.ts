import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { shiftToWake, unionSlots } from "./shift.ts";

const M = 60_000;
const H = 60 * M;
const t = (h: number, m = 0) => new Date(2026, 5, 10, h, m).getTime();
const blk = (id: string, sh: number, eh: number) => ({ id, startMs: t(sh), endMs: t(eh) });

test("birleşim: kesişen ve bitişik aralıklar tek parça olur", () => {
  const u = unionSlots([{ start: 0, end: 10 }, { start: 20, end: 30 }], [{ start: 5, end: 20 }, { start: 40, end: 50 }]);
  assert.deepEqual(u, [{ start: 0, end: 30 }, { start: 40, end: 50 }]);
});

test("geç uyanınca bloklar aynı farkla, aralarındaki boşluk korunarak ileri alınır", () => {
  const blocks = [blk("a", 9, 10), blk("b", 11, 12)];
  const r = shiftToWake({ blocks, free: [{ start: t(12), end: t(22) }], anchorMs: t(12), bufferMs: 10 * M });
  assert.deepEqual(r.unfit, []);
  assert.deepEqual(r.moves.map((m) => [m.id, m.toStart, m.toEnd]), [
    ["a", t(12), t(13)],
    ["b", t(14), t(15)],
  ]);
});

test("sıra korunur ve sabit iskelete (ders) çarpan blok sonraki boşluğa itilir", () => {
  const blocks = [blk("a", 9, 10), blk("b", 11, 12)];
  // 12:00 uyanış; 14:00-15:00 ders. a → 12-13, b → 14-15 ders ile çakışır, 15:00'e itilir
  const free = [
    { start: t(12), end: t(14) },
    { start: t(15), end: t(22) },
  ];
  const r = shiftToWake({ blocks, free, anchorMs: t(12), bufferMs: 0 });
  assert.deepEqual(r.moves.map((m) => [m.id, m.toStart]), [
    ["a", t(12)],
    ["b", t(15)],
  ]);
});

test("zaten uyanma saatinden sonra başlayan plan değişmez", () => {
  const r = shiftToWake({ blocks: [blk("a", 13, 14)], free: [{ start: t(8), end: t(22) }], anchorMs: t(12), bufferMs: 0 });
  assert.deepEqual(r, { moves: [], unfit: [] });
});

test("sığmayan blok yerinde bırakılır ve unfit olarak bildirilir", () => {
  const r = shiftToWake({ blocks: [blk("a", 9, 12)], free: [{ start: t(12), end: t(13) }], anchorMs: t(12), bufferMs: 0 });
  assert.deepEqual(r.unfit, ["a"]);
  assert.equal(r.moves.length, 0);
});

test("blok süresi korunur ve başlangıçlar 15 dakikaya hizalanır", () => {
  const r = shiftToWake({ blocks: [{ id: "a", startMs: t(9), endMs: t(9) + 50 * M }], free: [{ start: t(12, 7), end: t(22) }], anchorMs: t(12, 7), bufferMs: 0 });
  assert.equal(r.moves[0].toStart, t(12, 15));
  assert.equal(r.moves[0].toEnd - r.moves[0].toStart, 50 * M);
  assert.ok(H > 0);
});
