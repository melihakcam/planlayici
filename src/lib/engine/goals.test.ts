import assert from "node:assert/strict";
import test from "node:test";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { distributeGoals, goalSessions, remainingSessions, sessionsForDay, suggestDaySessions } from "./goals.ts";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { applyTwinOverrides, buildTwin, learningNote, twinBest, type TwinInput } from "./twin.ts";

test("haftalık saat hedefi 45 dakikalık oturuma çevrilir", () => {
  assert.equal(goalSessions(8), 11);
  assert.equal(goalSessions(3), 4);
  assert.equal(goalSessions(0), 0);
  assert.equal(goalSessions(-5), 0);
});

test("kalan oturum kalan güne yayılır, en az bir oturum", () => {
  assert.equal(remainingSessions(8, 3), 8);
  assert.equal(sessionsForDay(8, 4), 2);
  assert.equal(sessionsForDay(8, 3), 3);
  assert.equal(sessionsForDay(1, 5), 1);
  assert.equal(sessionsForDay(5, 0), 0);
});

test("gün önerisi derin işleri öne alır ve hedefi aşmaz", () => {
  const out = suggestDaySessions(
    [
      { id: "a", weeklyHours: 4, placedSessions: 0, area: "kisisel" },
      { id: "b", weeklyHours: 8, placedSessions: 10, area: "yazilim" },
      { id: "c", weeklyHours: 0, placedSessions: 0, area: "okul" },
    ],
    2,
  );
  assert.deepEqual(out.map((x) => x.projectId), ["b", "a"]);
  assert.equal(out[0].sessions, 1);
  const deep = suggestDaySessions([{ id: "x", weeklyHours: 2, placedSessions: 0, area: "yazilim" }, { id: "y", weeklyHours: 2, placedSessions: 0, area: "kisisel" }], 2);
  assert.deepEqual(deep.map((x) => x.projectId), ["x", "y"]);
});

const input: TwinInput = {
  sleep: [
    { date: "2026-11-02", startMs: new Date(2026, 10, 2, 8, 0).getTime(), endMs: new Date(2026, 10, 2, 23, 30).getTime() },
    { date: "2026-11-09", startMs: new Date(2026, 10, 9, 8, 20).getTime(), endMs: new Date(2026, 10, 9, 23, 50).getTime() },
    { date: "2026-11-16", startMs: new Date(2026, 10, 16, 7, 40).getTime(), endMs: new Date(2026, 10, 16, 23, 40).getTime() },
  ],
  best: [{ startHour: 9, hours: 2 }],
  estimates: [{ key: "yazilim", label: "Yazılım", kind: "area", ratio: 1.3, n: 4 }],
  completion: { done: 8, partial: 2, skipped: 1, rate: 8 / 11 },
  postponed: [{ label: "Yazılım", count: 4 }],
  focusTotalMin: 600,
  focusDays: 5,
};

test("dijital ikiz uyku, verim ve süre sapmasını çıkarır", () => {
  const p = buildTwin(input);
  const monday = p.sleep[1];
  assert.equal(monday.wake, "08:00");
  assert.equal(monday.bed, "23:40");
  assert.deepEqual(p.best, { startHour: 9, endHour: 11 });
  assert.equal(p.estimates[0].ratio, 1.3);
  assert.equal(p.avgFocusMin, 120);
  assert.equal(p.completion.rate, 8 / 11);
});

test("elle düzeltme öğrenilen değerin önüne geçer", () => {
  const p = applyTwinOverrides(buildTwin(input), {
    "wake:1": "09:10",
    "bed:1": "00:15",
    "ratio:area:yazilim": 1.5,
    bestStart: 14,
    bestEnd: 17,
    completion: 90,
    focus: 150,
  });
  assert.equal(p.sleep[1].wake, "09:10");
  assert.equal(p.sleep[1].bed, "00:15");
  assert.equal(p.estimates[0].ratio, 1.5);
  assert.deepEqual(p.best, { startHour: 14, endHour: 17 });
  assert.equal(p.completion.rate, 0.9);
  assert.equal(p.avgFocusMin, 150);
  assert.deepEqual(twinBest({ bestStart: 14, bestEnd: 17 }), [{ startHour: 14, hours: 3 }]);
});

test("geçersiz düzeltmeler yok sayılır", () => {
  const p = buildTwin(input);
  const same = applyTwinOverrides(p, { "wake:1": "25:00", completion: 140, bestStart: 9 });
  assert.equal(same.sleep[1].wake, "08:00");
  assert.equal(same.completion.rate, 8 / 11);
  assert.deepEqual(same.best, p.best);
});

const at = (d: number, h: number, mi = 0) => new Date(2026, 11, d, h, mi).getTime();

test("haftalık hedef günlere yayılır, derin iş verimli saate konur, boş aralık dışına çıkılmaz", () => {
  const slots = [7, 8, 9].map((d) => ({ start: at(d, 9), end: at(d, 18) }));
  const r = distributeGoals({ needs: [{ id: "kod", minutes: 270, area: "yazilim" }], slots, best: [{ startHour: 14, hours: 3 }], bufferMs: 0, longBreakMs: 900_000 });
  assert.equal(r.placed.length, 6);
  assert.deepEqual(r.unplaced, []);
  for (const d of [7, 8, 9]) assert.equal(r.placed.filter((p) => new Date(p.start).getDate() === d).length, 2);
  assert.equal(r.placed[0].start, at(7, 14));
  for (const p of r.placed) {
    assert.equal(p.end - p.start, 45 * 60_000);
    assert.ok(slots.some((s) => s.start <= p.start && p.end <= s.end));
  }
});

test("sığmayan hedef oturumu açıkta kalır; günlük sınır aşılmaz", () => {
  const r = distributeGoals({ needs: [{ id: "a", minutes: 180 }], slots: [{ start: at(7, 20), end: at(7, 23) }], best: [], bufferMs: 0, longBreakMs: 900_000, dailyMaxMs: 90 * 60_000 });
  assert.equal(r.placed.length, 2);
  assert.deepEqual(r.unplaced, [{ projectId: "a", sessions: 2 }]);
});

test("öğrenme notu belirgin sapmayı söyler, yetersiz veride susar", () => {
  assert.equal(learningNote([{ key: "k", label: "Kodlama", kind: "area", ratio: 1.3, n: 4 }], true), "Kodlama işleri tahminden %30 uzun sürüyor, yarın buna göre planladım.");
  assert.equal(learningNote([{ key: "k", label: "Kodlama", kind: "area", ratio: 1.3, n: 2 }], true), null);
});
