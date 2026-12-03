import test from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { energyProfile, bestWindows, defaultEnergyCurve, type EnergyRecord } from "./energy.ts";

test("veri yokken varsayılan eğri: gün başında düşük, geç sabah zirve", () => {
  const p = energyProfile([], { dayStartHour: 8 });
  assert.equal(p.length, 24);
  assert.ok(p[8] < p[11], "uyanma saati zirveden düşük");
  const peak = p.indexOf(Math.max(...p.slice(8, 15)));
  assert.ok(peak >= 10 && peak <= 12, `zirve ${peak}`);
  assert.ok(p[14] < p[11], "öğleden sonra düşüş");
  assert.ok(p[16] > p[14], "ikinci zirve");
  assert.ok(p.every((x) => x >= 0 && x <= 1));
});

test("eğri uyanma saatine göre kayar (geç uyanan)", () => {
  const a = defaultEnergyCurve(8);
  const b = defaultEnergyCurve(13);
  assert.equal(b[13], a[8]);
  assert.equal(b[16], a[11]);
  assert.equal(defaultEnergyCurve(0)[3], a[11]);
});

test("gece yarısını aşan uyanma saati (22) bile 24 değer verir", () => {
  const p = defaultEnergyCurve(22);
  assert.equal(p.length, 24);
  assert.equal(p[22], 0.25);
  assert.equal(p[1], defaultEnergyCurve(8)[11]);
});

test("verim yüksek bir saat profile yansır", () => {
  const recs: EnergyRecord[] = [];
  for (let d = 1; d <= 20; d++) {
    // Yerel 20:00 (UTC 17:00 + 180 dk)
    recs.push({ start: `2026-11-${String(d).padStart(2, "0")}T17:00:00Z`, minutes: 60, outcome: "done" });
  }
  const base = energyProfile([], { tzOffsetMin: 180, dayStartHour: 8 });
  const p = energyProfile(recs, { tzOffsetMin: 180, dayStartHour: 8 });
  assert.ok(p[20] > 0.8, String(p[20]));
  assert.ok(p[20] > base[20]);
  assert.equal(p[3], base[3], "kayıt olmayan saat aynı kalır");
});

test("yapılmayan işler skoru düşürür; yarım arada kalır", () => {
  const mk = (outcome: EnergyRecord["outcome"]) =>
    energyProfile(
      Array.from({ length: 10 }, (_, i) => ({ start: `2026-11-${String(i + 1).padStart(2, "0")}T08:00:00Z`, minutes: 60, outcome })),
      { tzOffsetMin: 180 },
    )[11];
  assert.ok(mk("skipped") < mk("partial"));
  assert.ok(mk("partial") < mk("done"));
});

test("ince veri varsayılanı çok oynatmaz", () => {
  const base = energyProfile([], { dayStartHour: 8 });
  const p = energyProfile([{ start: "2026-11-01T08:00:00Z", minutes: 60, outcome: "skipped" }], { tzOffsetMin: 180, dayStartHour: 8 });
  assert.ok(Math.abs(p[11] - base[11]) < base[11] * 0.5 + 1e-9);
  assert.ok(p[11] > 0.3);
});

test("saati aşan kayıt iki saate bölünür (sabit ofset, gece yarısı dahil)", () => {
  // Yerel 23:30 – 00:30
  const p = energyProfile([{ start: "2026-11-01T20:30:00Z", minutes: 60, outcome: "done" }], { tzOffsetMin: 180, priorHours: 0.5 });
  const base = energyProfile([], { tzOffsetMin: 180, priorHours: 0.5 });
  assert.ok(p[23] > base[23]);
  assert.ok(p[0] > base[0]);
});

test("enerji filtresi yalnızca ilgili kayıtları sayar", () => {
  const recs: EnergyRecord[] = Array.from({ length: 10 }, (_, i) => ({
    start: `2026-11-${String(i + 1).padStart(2, "0")}T08:00:00Z`,
    minutes: 60,
    outcome: "done" as const,
    energy: "hafif" as const,
  }));
  const base = energyProfile([], { tzOffsetMin: 180 });
  const derin = energyProfile(recs, { tzOffsetMin: 180, energy: "derin" });
  assert.deepEqual(derin, base);
});

test("geçersiz kayıtlar yok sayılır", () => {
  const p = energyProfile([{ start: "bozuk", minutes: 60, outcome: "done" }, { start: "2026-11-01T08:00:00Z", minutes: 0, outcome: "done" }], {});
  assert.deepEqual(p, energyProfile([], {}));
});

test("bestWindows: en iyi pencereler, çakışmadan", () => {
  const p = energyProfile([], { dayStartHour: 8 });
  const w = bestWindows(p, 120, 2);
  assert.equal(w.length, 2);
  assert.equal(w[0].hours, 2);
  assert.ok(w[0].score >= w[1].score);
  const a = new Set([w[0].startHour, (w[0].startHour + 1) % 24]);
  assert.ok(!a.has(w[1].startHour) && !a.has((w[1].startHour + 1) % 24));
  assert.ok(w[0].startHour >= 9 && w[0].startHour <= 11, `başlangıç ${w[0].startHour}`);
});

test("bestWindows: 90 dk iki saate yuvarlanır, 0 dk bir saat; geçersiz profil boş", () => {
  const p = energyProfile([], {});
  assert.equal(bestWindows(p, 90, 1)[0].hours, 2);
  assert.equal(bestWindows(p, 0, 1)[0].hours, 1);
  assert.deepEqual(bestWindows([1, 2, 3], 60, 1), []);
  assert.deepEqual(bestWindows(p, 60, 0), []);
});

test("bestWindows gece yarısını aşabilir", () => {
  const p = new Array(24).fill(0.1);
  p[23] = 0.9;
  p[0] = 0.9;
  const [w] = bestWindows(p, 120, 1);
  assert.equal(w.startHour, 23);
  assert.equal(w.endHour, 1);
});
