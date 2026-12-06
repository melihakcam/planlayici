import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { buildProposal } from "./replan.ts";

test("öneri: kayan bloklar görev bazında toplanır, yalnızca yanıtsızlar silinir", () => {
  const missed = [
    { eventId: "e1", taskId: "a", title: "Rapor", startMs: 2000, endMs: 3000, hasOutcome: false },
    { eventId: "e0", taskId: "a", title: "Rapor", startMs: 1000, endMs: 1500, hasOutcome: true },
    { eventId: "e2", taskId: "b", title: "Kod", startMs: 500, endMs: 900, hasOutcome: false },
  ];
  const placed = [
    { taskId: "a", title: "Rapor", start: "2026-03-05T10:00:00.000Z", end: "2026-03-05T11:00:00.000Z" },
    { taskId: "a", title: "Rapor", start: "2026-03-05T08:00:00.000Z", end: "2026-03-05T09:00:00.000Z" },
  ];
  const p = buildProposal(missed, placed, [{ taskId: "b", title: "Kod", minutesLeft: 45 }]);
  assert.equal(p.items.length, 2);
  assert.deepEqual(p.items[0].from, [1000, 2000]);
  assert.equal(p.items[0].to[0].start, "2026-03-05T08:00:00.000Z");
  assert.equal(p.items[1].unplacedMin, 45);
  assert.deepEqual(p.drops, ["e1", "e2"]);
  assert.equal(p.moved, 3);
});

test("öneri: onayda aynen uygulanacak bloklar (creates) döner", () => {
  const missed = [{ eventId: "e1", taskId: "a", title: "Rapor", startMs: 2000, endMs: 3000, hasOutcome: false }];
  const placed = [
    { taskId: "a", title: "Rapor", start: "2026-03-05T10:00:00.000Z", end: "2026-03-05T11:00:00.000Z", part: "1/2" },
    { taskId: "x", title: "Başka", start: "2026-03-05T12:00:00.000Z", end: "2026-03-05T13:00:00.000Z" },
  ];
  const p = buildProposal(missed, placed, []);
  assert.deepEqual(p.creates, [{ taskId: "a", title: "Rapor", start: "2026-03-05T10:00:00.000Z", end: "2026-03-05T11:00:00.000Z", part: "1/2" }]);
});

// @ts-ignore node dosya uzantısı ister, tsc istemez
import { isSmallChange, overrunBlocks } from "./replan.ts";

const h = (d: number, hh: number, mm = 0) => new Date(2026, 11, d, hh, mm).getTime();
const move = (taskId: string, from: number, to: number) => ({
  taskId,
  title: taskId,
  from: [from],
  to: [{ start: new Date(to).toISOString(), end: new Date(to + 1_800_000).toISOString() }],
  unplacedMin: 0,
});
const proposal = (...items: ReturnType<typeof move>[]) => ({
  items,
  drops: items.map((i) => i.taskId),
  creates: items.map((i) => ({ taskId: i.taskId, title: i.title, ...i.to[0] })),
});

test("toparlama: aynı gün, 2 saat içinde ve sıra korunuyorsa küçük değişiklik", () => {
  assert.ok(isSmallChange(proposal(move("a", h(7, 10), h(7, 11)), move("b", h(7, 11), h(7, 12))), 0, "2026-12-07"));
});

test("toparlama: başka gün, uzun kaydırma, sıra değişimi, çok blok ya da açıkta iş büyük değişiklik", () => {
  const d = "2026-12-07";
  assert.ok(!isSmallChange(proposal(move("a", h(7, 10), h(8, 10))), 0, d));
  assert.ok(!isSmallChange(proposal(move("a", h(7, 10), h(7, 13))), 0, d));
  assert.ok(!isSmallChange(proposal(move("a", h(7, 10), h(7, 12)), move("b", h(7, 11), h(7, 11, 15))), 0, d));
  assert.ok(!isSmallChange(proposal(...["a", "b", "c", "d"].map((x, i) => move(x, h(7, 9 + i), h(7, 10 + i)))), 0, d));
  assert.ok(!isSmallChange(proposal(move("a", h(7, 10), h(7, 11))), 1, d));
});

test("toparlama: uzayan odak oturumu sonraki bloğu yerinden eder", () => {
  const blocks = [
    { eventId: "e1", taskId: "a", startMs: h(7, 10), endMs: h(7, 11) },
    { eventId: "e2", taskId: "b", startMs: h(7, 11, 10), endMs: h(7, 12) },
    { eventId: "e3", taskId: "c", startMs: h(7, 15), endMs: h(7, 16) },
  ];
  assert.deepEqual(overrunBlocks(blocks, [{ taskId: "a", startMs: h(7, 10), endMs: h(7, 11, 40) }], h(7, 11, 40)), ["e2"]);
  assert.deepEqual(overrunBlocks(blocks, [{ taskId: "a", startMs: h(7, 10), endMs: h(7, 11) }], h(7, 11)), []);
});
