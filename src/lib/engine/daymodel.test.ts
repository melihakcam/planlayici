import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { clipWindowToSleep, estimateSleep, median, oneOffShifts, withTravel } from "./daymodel.ts";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { planningWindows, subtractBusy } from "./window.ts";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { shiftToWake } from "./shift.ts";

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const H = 3_600_000;
const MIN = 60_000;

test("ortanca: tek ve çift sayıda kayıt", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 3);
  assert.equal(median([]), null);
});

test("uyku kaydı yoksa ayarlardaki saatler kullanılır", () => {
  const p = estimateSleep({ date: "2026-12-07", samples: [], settings: { bedtime: "23:30", wake: "08:00" } });
  assert.equal(p.wakeMs, at(2026, 12, 7, 8));
  assert.equal(p.bedMs, at(2026, 12, 7, 23, 30));
  assert.equal(p.hardStopMs, at(2026, 12, 7, 23));
  assert.equal(p.source, "settings");
});

test("son 4 haftanın aynı gün kayıtlarından uyanma ve yatış ortancası öğrenilir", () => {
  const samples = [
    { date: "2026-11-16", startMs: at(2026, 11, 16, 9, 10), endMs: at(2026, 11, 16, 23, 20) },
    { date: "2026-11-23", startMs: at(2026, 11, 23, 8, 50), endMs: at(2026, 11, 23, 23, 40) },
    { date: "2026-11-30", startMs: at(2026, 11, 30, 9, 30), endMs: at(2026, 11, 30, 23, 10) },
  ];
  const p = estimateSleep({ date: "2026-12-07", samples, settings: { bedtime: "23:30", wake: "08:00" } });
  assert.equal(p.source, "learned");
  assert.equal(p.wakeMs, at(2026, 12, 7, 9, 10));
  assert.equal(p.hardStopMs, at(2026, 12, 7, 22, 50));
});

test("bugün güne başla basıldıysa gerçek uyanma saati kullanılır", () => {
  const p = estimateSleep({
    date: "2026-12-07",
    samples: [],
    settings: { bedtime: "23:30", wake: "08:00" },
    todayState: { startMs: at(2026, 12, 7, 12, 40), endMs: null },
  });
  assert.equal(p.wakeMs, at(2026, 12, 7, 12, 40));
  assert.equal(p.source, "actual");
});

test("gece yarısını geçen yatış ertesi güne sarkar ve sert sınır 30 dk öncedir", () => {
  const p = estimateSleep({ date: "2026-12-07", samples: [], settings: { bedtime: "01:30", wake: "09:00" } });
  assert.equal(p.bedMs, at(2026, 12, 8, 1, 30));
  assert.equal(p.hardStopMs, at(2026, 12, 8, 1));
});

test("gece planı uyku penceresine taşmaz", () => {
  const plan = { wakeMs: at(2026, 12, 7, 9), hardStopMs: at(2026, 12, 7, 23) };
  assert.deepEqual(clipWindowToSleep({ start: at(2026, 12, 7, 8), end: at(2026, 12, 7, 22) }, plan), {
    start: at(2026, 12, 7, 9),
    end: at(2026, 12, 7, 22),
  });
  assert.deepEqual(clipWindowToSleep({ start: at(2026, 12, 7, 22), end: at(2026, 12, 7, 23, 30) }, plan), {
    start: at(2026, 12, 7, 22),
    end: at(2026, 12, 7, 23),
  });
  assert.equal(clipWindowToSleep({ start: at(2026, 12, 7, 23), end: at(2026, 12, 8, 1) }, plan), null);
});

test("planlama penceresi uyku sınırlarına kırpılır; 00:30–04:00 planı geceye taşmaz", () => {
  const states = new Map([["2026-12-07", { startMs: at(2026, 12, 7, 0, 30), endMs: null }]]);
  const w = planningWindows({
    fromMs: at(2026, 12, 7, 0, 30),
    days: 1,
    fallback: () => null,
    dayStates: states,
    wakeHours: 16,
    sleep: () => ({ wakeMs: at(2026, 12, 7, 0, 30), hardStopMs: at(2026, 12, 7, 3, 30) }),
  });
  assert.deepEqual(w, [{ start: at(2026, 12, 7, 0, 30), end: at(2026, 12, 7, 3, 30) }]);
});

test("izinli plan penceresi uyandıktan önce başlamaz", () => {
  const w = planningWindows({
    fromMs: at(2026, 12, 7, 6),
    days: 1,
    fallback: () => ({ start: "07:00", end: "23:59" }),
    sleep: () => ({ wakeMs: at(2026, 12, 7, 8), hardStopMs: at(2026, 12, 7, 23) }),
  });
  assert.deepEqual(w, [{ start: at(2026, 12, 7, 8), end: at(2026, 12, 7, 23) }]);
});

test("tek seferlik vardiya ve gece vardiyası", () => {
  const s = oneOffShifts(
    [
      { date: "2026-12-07", start: "18:00", end: "22:00" },
      { date: "2026-12-08", start: "22:00", end: "06:00" },
    ],
    at(2026, 12, 7),
    at(2026, 12, 9),
  );
  assert.deepEqual(s, [
    { start: at(2026, 12, 7, 18), end: at(2026, 12, 7, 22) },
    { start: at(2026, 12, 8, 22), end: at(2026, 12, 9, 6) },
  ]);
});

test("yol süresi ilk bloktan önce ve son bloktan sonra eklenir, ardışık dersler arasına girmez", () => {
  const school = [
    { start: at(2026, 12, 7, 9), end: at(2026, 12, 7, 10) },
    { start: at(2026, 12, 7, 10), end: at(2026, 12, 7, 11) },
  ];
  assert.deepEqual(withTravel(school, 30), [
    { start: at(2026, 12, 7, 8, 30), end: at(2026, 12, 7, 9) },
    { start: at(2026, 12, 7, 11), end: at(2026, 12, 7, 11, 30) },
  ]);
  assert.deepEqual(withTravel(school, 0), []);
  assert.ok(30 * MIN === 30 * MIN && H > 0);
});

test("sabah kaydırması: gece 00:30'da güne başla basılsa da hiçbir blok 00:30-04:00 arasına gitmez", () => {
  const state = { startMs: at(2026, 12, 7, 0, 30), endMs: null };
  const sleep = estimateSleep({ date: "2026-12-07", samples: [], settings: { bedtime: "23:30", wake: "08:00" }, todayState: state });
  assert.equal(sleep.wakeMs, at(2026, 12, 7, 8));
  const free = planningWindows({
    fromMs: at(2026, 12, 7, 0, 30),
    days: 1,
    fallback: () => ({ start: "00:00", end: "23:59" }),
    dayStates: new Map([["2026-12-07", state]]),
    sleep: () => sleep,
  });
  const blocks = [0, 1, 2].map((i) => ({ id: String(i), startMs: at(2026, 12, 6, 18 + i), endMs: at(2026, 12, 6, 19 + i) }));
  const r = shiftToWake({ blocks, free, anchorMs: at(2026, 12, 7, 0, 30), bufferMs: 0 });
  assert.equal(r.moves.length, 3);
  for (const m of r.moves) assert.ok(m.toStart >= at(2026, 12, 7, 8) && m.toEnd <= at(2026, 12, 7, 23));
});

test("sabah kaydırması: güne sığmayan blok geceye atılmaz", () => {
  const free = [{ start: at(2026, 12, 7, 22), end: at(2026, 12, 7, 23) }];
  const blocks = [0, 1].map((i) => ({ id: String(i), startMs: at(2026, 12, 7, 9 + i), endMs: at(2026, 12, 7, 10 + i) }));
  const r = shiftToWake({ blocks, free, anchorMs: at(2026, 12, 7, 22), bufferMs: 0 });
  assert.equal(r.moves.length, 1);
  assert.deepEqual(r.unfit, ["1"]);
});

test("vardiya ve yol tamponu planlanabilir zamandan düşer; ayrı vardiyaların her birine yol eklenir", () => {
  const work = [
    { start: at(2026, 12, 7, 9), end: at(2026, 12, 7, 12) },
    { start: at(2026, 12, 7, 17), end: at(2026, 12, 7, 20) },
  ];
  const free = subtractBusy([{ start: at(2026, 12, 7, 8), end: at(2026, 12, 7, 23) }], [...work, ...withTravel(work, 30)]);
  assert.deepEqual(free, [
    { start: at(2026, 12, 7, 8), end: at(2026, 12, 7, 8, 30) },
    { start: at(2026, 12, 7, 12, 30), end: at(2026, 12, 7, 16, 30) },
    { start: at(2026, 12, 7, 20, 30), end: at(2026, 12, 7, 23) },
  ]);
});
