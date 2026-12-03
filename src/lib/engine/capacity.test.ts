import test from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { dayCapacity, formatMinutes } from "./capacity.ts";

test("formatMinutes", () => {
  assert.equal(formatMinutes(45), "45 dk");
  assert.equal(formatMinutes(240), "4 sa");
  assert.equal(formatMinutes(90), "1 sa 30 dk");
  assert.equal(formatMinutes(0), "0 dk");
});

test("rahat gün: ok ve mesaj yok", () => {
  const r = dayCapacity(480, [{ minutes: 120, energy: "derin" }, { minutes: 60, energy: "hafif" }]);
  assert.equal(r.level, "ok");
  assert.deepEqual(r.messages, []);
  assert.equal(r.plannedMin, 180);
  assert.equal(r.deepMin, 120);
  assert.equal(r.overBy, 0);
});

test("derin iş sınırı aşılırsa Türkçe uyarı", () => {
  const r = dayCapacity(720, [{ minutes: 360, energy: "derin" }]);
  assert.equal(r.level, "asiri");
  assert.ok(r.messages.includes("Bugün en fazla ~4 sa derin iş sığar, 6 sa planladın."), r.messages.join("|"));
  assert.equal(r.overBy, 120);
});

test("sınırı az aşan derin iş 'dolu'", () => {
  const r = dayCapacity(720, [{ minutes: 270, energy: "derin" }]);
  assert.equal(r.level, "dolu");
});

test("çarpan düzeltilmiş süreyi büyütür", () => {
  const r = dayCapacity(300, [{ minutes: 200, energy: "hafif" }], 1.5);
  assert.equal(r.adjustedMin, 300);
  assert.equal(r.level, "dolu");
  const r2 = dayCapacity(300, [{ minutes: 240, energy: "hafif" }], 1.5);
  assert.equal(r2.level, "asiri");
  assert.equal(r2.overBy, 60);
  assert.ok(r2.messages.some((m) => m.includes("×1.5")));
});

test("boş süre sıfırken plan varsa aşırı", () => {
  const r = dayCapacity(0, [{ minutes: 30, energy: "hafif" }]);
  assert.equal(r.level, "asiri");
  assert.match(r.messages[0], /boş zaman yok/);
});

test("görev yoksa ok; negatif ve geçersiz süreler yok sayılır", () => {
  assert.equal(dayCapacity(0, []).level, "ok");
  const r = dayCapacity(-50, [{ minutes: -10, energy: "derin" }, { minutes: NaN, energy: "derin" }]);
  assert.equal(r.freeMin, 0);
  assert.equal(r.plannedMin, 0);
  assert.equal(r.level, "ok");
});

test("özel derin iş sınırı", () => {
  const r = dayCapacity(600, [{ minutes: 150, energy: "derin" }], 1, 120);
  assert.equal(r.level, "dolu");
  assert.match(r.messages[0], /~2 sa derin iş/);
});
