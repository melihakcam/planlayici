import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { computeStreak, streakLine } from "./streak.ts";

test("bugün dahil üst üste günler", () => {
  const s = computeStreak(["2026-03-08", "2026-03-09", "2026-03-10"], "2026-03-10");
  assert.equal(s.current, 3);
  assert.equal(s.best, 3);
  assert.equal(s.doneToday, true);
  assert.equal(s.broken, false);
});

test("bugün henüz yapılmadıysa dünden gelen seri sürer", () => {
  const s = computeStreak(["2026-03-08", "2026-03-09"], "2026-03-10");
  assert.equal(s.current, 2);
  assert.equal(s.doneToday, false);
  assert.equal(s.broken, false);
});

test("bir gün atlanınca seri sıfırlanır ve kırılmış sayılır", () => {
  const s = computeStreak(["2026-03-05", "2026-03-06", "2026-03-07"], "2026-03-10");
  assert.equal(s.current, 0);
  assert.equal(s.best, 3);
  assert.equal(s.broken, true);
});

test("en uzun seri eski bir döneme ait olabilir", () => {
  const s = computeStreak(["2026-02-01", "2026-02-02", "2026-02-03", "2026-02-04", "2026-03-10"], "2026-03-10");
  assert.equal(s.current, 1);
  assert.equal(s.best, 4);
});

test("ay ve yıl sınırlarında günler ardışık sayılır", () => {
  const s = computeStreak(["2025-12-30", "2025-12-31", "2026-01-01"], "2026-01-01");
  assert.equal(s.current, 3);
});

test("tekrarlı, geçersiz ve gelecekteki tarihler seriyi bozmaz", () => {
  const s = computeStreak(["2026-03-10", "2026-03-10", "bozuk", "2026-03-12"], "2026-03-10");
  assert.equal(s.current, 1);
  assert.equal(s.best, 1);
});

test("hiç veri yoksa seri 0 ve kırılmış değil", () => {
  const s = computeStreak([], "2026-03-10");
  assert.deepEqual(s, { current: 0, best: 0, doneToday: false, broken: false });
});

test("rozet metinleri: suçlama yok, nazik yeniden başlangıç", () => {
  assert.equal(streakLine("plan", computeStreak(["2026-03-09", "2026-03-10"], "2026-03-10")), "üst üste 2 gün planladın");
  assert.equal(streakLine("close", computeStreak(["2026-03-10"], "2026-03-10")), "1 gün gün sonu kapanışı");
  const broken = computeStreak(["2026-03-01"], "2026-03-10");
  assert.match(streakLine("plan", broken), /yeni bir seri/i);
  assert.ok(!/kaçırdın|bozuldu|kaybettin/i.test(streakLine("plan", broken)));
});
