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

test("sığmayan blok meşgul sayılır: önceki blok onun üstüne taşınmaz (A 9-11, B 11-12, uyanma 10)", () => {
  const blocks = [blk("a", 9, 11), blk("b", 11, 12)];
  const r = shiftToWake({ blocks, free: [{ start: t(10), end: t(12) }], anchorMs: t(10), bufferMs: 0 });
  assert.deepEqual(r.moves, []);
  assert.deepEqual(r.unfit, ["a"]);
});

test("anchor'dan sonra başlayan blok kaydırılmaz", () => {
  const blocks = [blk("a", 9, 10), blk("b", 13, 14)];
  const r = shiftToWake({ blocks, free: [{ start: t(12), end: t(22) }], anchorMs: t(12), bufferMs: 0 });
  assert.deepEqual(r.moves.map((m) => [m.id, m.toStart]), [["a", t(12)]]);
});

test("rastgele girdilerde hiçbir blok çakışmaz ve sabit iskelete girmez", () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let n = 0; n < 300; n++) {
    const buffer = rnd() < 0.5 ? 0 : 10 * M;
    const anchor = t(8) + Math.floor(rnd() * 8) * 15 * M;
    const blocks: { id: string; startMs: number; endMs: number }[] = [];
    let cur = t(6);
    for (let k = 0; k < 1 + Math.floor(rnd() * 5); k++) {
      cur += Math.floor(rnd() * 4) * 15 * M;
      const len = (1 + Math.floor(rnd() * 6)) * 15 * M;
      blocks.push({ id: "b" + k, startMs: cur, endMs: cur + len });
      cur += len + buffer;
    }
    // boş aralıklar: rastgele parçalar + blokların kendi yerleri (anchor'dan sonrası)
    const base: { start: number; end: number }[] = [];
    for (let k = 0; k < 4; k++) {
      const st = t(6) + Math.floor(rnd() * 56) * 15 * M;
      base.push({ start: st, end: st + (1 + Math.floor(rnd() * 12)) * 15 * M });
    }
    const free = unionSlots(base, blocks.map((b) => ({ start: b.startMs - buffer, end: b.endMs + buffer })))
      .map((x) => ({ start: Math.max(x.start, anchor), end: x.end }))
      .filter((x) => x.end > x.start);
    const r = shiftToWake({ blocks, free, anchorMs: anchor, bufferMs: buffer });
    const pos = blocks.map((b) => {
      const m = r.moves.find((x) => x.id === b.id);
      return { id: b.id, s: m ? m.toStart : b.startMs, e: m ? m.toEnd : b.endMs };
    });
    pos.sort((x, y) => x.s - y.s);
    for (let k = 1; k < pos.length; k++) assert.ok(pos[k].s >= pos[k - 1].e, `çakışma (tur ${n}): ${JSON.stringify(pos)}`);
    for (const m of r.moves) assert.ok(free.some((f) => f.start <= m.toStart && m.toEnd <= f.end), "taşınan blok boşluk dışında");
  }
});
