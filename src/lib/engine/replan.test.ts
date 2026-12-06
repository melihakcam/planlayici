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

test("toparlama: uzayan iş arkadaki blokları zincir hâlinde yerinden eder, boşlukta zincir biter", () => {
  const blocks = [
    { eventId: "a1", taskId: "a", startMs: h(7, 10), endMs: h(7, 10, 50) },
    { eventId: "b1", taskId: "b", startMs: h(7, 11), endMs: h(7, 12) },
    { eventId: "c1", taskId: "c", startMs: h(7, 12, 10), endMs: h(7, 13, 10) },
    { eventId: "d1", taskId: "d", startMs: h(7, 13, 20), endMs: h(7, 14, 20) },
    { eventId: "e1", taskId: "e", startMs: h(7, 17), endMs: h(7, 18) },
  ];
  // Odak 40 dk uzadı (11:30'da bitti): b 11:40'a, c 12:50'ye, d 14:00'e itilir; 17:00'deki e yerinde kalır.
  const focus = [{ taskId: "a", startMs: h(7, 10), endMs: h(7, 11, 30) }];
  assert.deepEqual(overrunBlocks(blocks, focus, h(7, 11, 30), 10 * 60_000), ["b1", "c1", "d1"]);
});

test("toparlama: uzayan iş yüzünden başka güne giden işin nedeni gösterilir, yapılmadı sayılacak blok düşülür", () => {
  const missed = [
    { eventId: "b1", taskId: "b", title: "B", startMs: h(7, 11), endMs: h(7, 12), hasOutcome: false, overrun: true },
    { eventId: "d1", taskId: "d", title: "D", startMs: h(7, 13, 20), endMs: h(7, 14, 20), hasOutcome: false, overrun: true },
  ];
  const placed = [
    { taskId: "b", title: "B", start: new Date(h(7, 11, 45)).toISOString(), end: new Date(h(7, 12, 45)).toISOString() },
    { taskId: "d", title: "D", start: new Date(h(8, 9)).toISOString(), end: new Date(h(8, 10)).toISOString(), reason: "Öncelik 4" },
  ];
  const p = buildProposal(missed, placed, []);
  assert.match(p.items[0].reason ?? "", /ileri kaydı/);
  assert.match(p.items[1].reason ?? "", /yer kalmadı/);
  assert.match(p.creates[1].reason ?? "", /yer kalmadı/);
  assert.deepEqual(p.drops, ["b1", "d1"]);
  // Uzayan işle ilgisi olmayan kaymada neden alanı eklenmez
  const plain = buildProposal([{ ...missed[0], overrun: undefined }], placed, []);
  assert.equal(plain.items[0].reason, undefined);
});
