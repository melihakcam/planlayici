import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { clipToHourWindows, dateKey, inHourWindows, planningWindows, skeletonBusy, subtractBusy } from "./window.ts";

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const H = 3_600_000;
const work = (w: number) => (w >= 1 && w <= 5 ? { start: "09:00", end: "18:00" } : null);

test("güne başla basılmamışsa ayarlardaki saatler kullanılır", () => {
  const w = planningWindows({ fromMs: at(2026, 3, 4, 7), days: 1, fallback: work }); // Çarşamba
  assert.deepEqual(w, [{ start: at(2026, 3, 4, 9), end: at(2026, 3, 4, 18) }]);
});

test("güne başla: pencere uyanma anından başlar ve uyanıklık süresi kadar sürer", () => {
  const states = new Map([[dateKey(new Date(2026, 2, 4)), { startMs: at(2026, 3, 4, 13, 30), endMs: null }]]);
  const w = planningWindows({ fromMs: at(2026, 3, 4, 7), days: 1, fallback: work, dayStates: states, wakeHours: 16 });
  assert.deepEqual(w, [{ start: at(2026, 3, 4, 13, 30), end: at(2026, 3, 4, 13, 30) + 16 * H }]);
});

test("planlanan bitiş verilmişse pencere onda biter", () => {
  const states = new Map([[dateKey(new Date(2026, 2, 4)), { startMs: at(2026, 3, 4, 10), endMs: at(2026, 3, 4, 23) }]]);
  const [w] = planningWindows({ fromMs: at(2026, 3, 4, 7), days: 1, fallback: work, dayStates: states });
  assert.equal(w.end, at(2026, 3, 4, 23));
});

test("ertesi gün penceresi önceki günün gece sarkmasıyla çakışmaz", () => {
  const states = new Map([[dateKey(new Date(2026, 2, 4)), { startMs: at(2026, 3, 4, 20), endMs: null }]]); // 20:00 + 16sa = 12:00 ertesi gün
  const w = planningWindows({ fromMs: at(2026, 3, 4, 7), days: 2, fallback: work, dayStates: states });
  assert.equal(w.length, 2);
  assert.equal(w[0].end, at(2026, 3, 5, 12));
  assert.equal(w[1].start, at(2026, 3, 5, 12));
  assert.equal(w[1].end, at(2026, 3, 5, 18));
});

test("planlanmayan gün (hafta sonu) atlanır", () => {
  const w = planningWindows({ fromMs: at(2026, 3, 7, 8), days: 1, fallback: work }); // Cumartesi
  assert.deepEqual(w, []);
});

test("iskelet: dönem içindeki dersler ve mesai dolu sayılır, sınav haftası atlanır", () => {
  const courses = [{ weekday: 3, start_time: "10:00", end_time: "12:00" }];
  const base = { fromMs: at(2026, 3, 4), toMs: at(2026, 3, 5), courses, semesterStart: "2026-02-01", semesterEnd: "2026-06-01" };
  assert.deepEqual(skeletonBusy(base), [{ start: at(2026, 3, 4, 10), end: at(2026, 3, 4, 12) }]);
  assert.deepEqual(skeletonBusy({ ...base, skipRanges: [{ start: "2026-03-02", end: "2026-03-08" }] }), []);
  assert.deepEqual(skeletonBusy({ ...base, semesterEnd: "2026-03-01" }), []);
  const job = skeletonBusy({ ...base, courses: [], job: { days: "3", start: "13:00", end: "17:30" } });
  assert.deepEqual(job, [{ start: at(2026, 3, 4, 13), end: at(2026, 3, 4, 17, 30) }]);
});

test("gece vardiyası ertesi güne sarkar", () => {
  const job = { days: "3", start: "22:00", end: "06:00" };
  const b = skeletonBusy({ fromMs: at(2026, 3, 5, 0), toMs: at(2026, 3, 5, 12), courses: [], job });
  assert.deepEqual(b, [{ start: at(2026, 3, 4, 22), end: at(2026, 3, 5, 6) }]);
});

test("boş aralıklar: pencereden ders, mesai ve tampon çıkarılır", () => {
  const win = [{ start: at(2026, 3, 4, 9), end: at(2026, 3, 4, 18) }];
  const busy = [
    { start: at(2026, 3, 4, 10), end: at(2026, 3, 4, 12) },
    { start: at(2026, 3, 4, 14), end: at(2026, 3, 4, 16) },
  ];
  const free = subtractBusy(win, busy, 0);
  assert.deepEqual(free, [
    { start: at(2026, 3, 4, 9), end: at(2026, 3, 4, 10) },
    { start: at(2026, 3, 4, 12), end: at(2026, 3, 4, 14) },
    { start: at(2026, 3, 4, 16), end: at(2026, 3, 4, 18) },
  ]);
  const buffered = subtractBusy(win, busy, 10 * 60_000);
  assert.equal(buffered[0].end, at(2026, 3, 4, 9, 50));
  assert.equal(buffered[1].start, at(2026, 3, 4, 12, 15)); // 12:10 → 15 dk adıma yuvarlanır
});

test("verimli saat penceresi: boşluk pencereyle kesilir", () => {
  const slot = { start: at(2026, 3, 4, 9), end: at(2026, 3, 4, 18) };
  const c = clipToHourWindows(slot, [{ startHour: 14, hours: 2 }], H);
  assert.deepEqual(c, { start: at(2026, 3, 4, 14), end: at(2026, 3, 4, 16) });
  assert.equal(clipToHourWindows(slot, [{ startHour: 14, hours: 2 }], 3 * H), null);
  assert.equal(inHourWindows(at(2026, 3, 4, 23), [{ startHour: 22, hours: 4 }]), true);
  assert.equal(inHourWindows(at(2026, 3, 4, 3), [{ startHour: 22, hours: 4 }]), false);
});

test("gece yarısını geçen gün: dün 13:00'te başlayan gün, şimdi 01:00 → 01:00–03:00 planlanabilir", () => {
  const states = new Map([[dateKey(new Date(2026, 2, 3)), { startMs: at(2026, 3, 3, 13), endMs: at(2026, 3, 4, 3) }]]);
  const w = planningWindows({ fromMs: at(2026, 3, 4, 1), days: 1, fallback: work, dayStates: states });
  assert.deepEqual(w, [
    { start: at(2026, 3, 4, 1), end: at(2026, 3, 4, 3) },
    { start: at(2026, 3, 4, 9), end: at(2026, 3, 4, 18) },
  ]);
});

test("gece yarısını geçen gün: bitiş yoksa uyanıklık süresi kadar sürer ve şu ana kırpılır", () => {
  const states = new Map([[dateKey(new Date(2026, 2, 3)), { startMs: at(2026, 3, 3, 13), endMs: null }]]);
  const w = planningWindows({ fromMs: at(2026, 3, 4, 1), days: 1, fallback: work, dayStates: states, wakeHours: 16 });
  assert.deepEqual(w[0], { start: at(2026, 3, 4, 1), end: at(2026, 3, 4, 5) });
});

test("dünün kaydı kapanmışsa (pencere şimdiden önce bitti) dünden pencere gelmez", () => {
  const states = new Map([[dateKey(new Date(2026, 2, 3)), { startMs: at(2026, 3, 3, 9), endMs: at(2026, 3, 3, 23) }]]);
  const w = planningWindows({ fromMs: at(2026, 3, 4, 1), days: 1, fallback: work, dayStates: states });
  assert.deepEqual(w, [{ start: at(2026, 3, 4, 9), end: at(2026, 3, 4, 18) }]);
});

test("dün için kayıt yoksa dünün ayar saatlerine düşülmez", () => {
  const w = planningWindows({ fromMs: at(2026, 3, 4, 1), days: 1, fallback: () => ({ start: "20:00", end: "23:00" }) });
  assert.deepEqual(w, [{ start: at(2026, 3, 4, 20), end: at(2026, 3, 4, 23) }]);
});
