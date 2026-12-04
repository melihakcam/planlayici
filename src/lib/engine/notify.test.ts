import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { dayActive, hmToMin, inQuiet, notifyAllowed } from "./notify.ts";

const at = (h: number, m = 0) => new Date(2026, 5, 10, h, m).getTime();
const quiet = { from: "00:30", to: "07:30" };

test("saat metni dakikaya çevrilir, geçersiz değer null", () => {
  assert.equal(hmToMin("07:30"), 450);
  assert.equal(hmToMin("7:05"), 425);
  assert.equal(hmToMin("24:00"), null);
  assert.equal(hmToMin(""), null);
});

test("sessiz saat: gece yarısını aşan aralık", () => {
  assert.equal(inQuiet(at(0, 29), quiet), false);
  assert.equal(inQuiet(at(0, 30), quiet), true);
  assert.equal(inQuiet(at(3), quiet), true);
  assert.equal(inQuiet(at(7, 29), quiet), true);
  assert.equal(inQuiet(at(7, 30), quiet), false);
  const late = { from: "23:00", to: "07:00" };
  assert.equal(inQuiet(at(23, 30), late), true);
  assert.equal(inQuiet(at(12), late), false);
});

test("sessiz saat: aynı gün içindeki aralık ve kapalı durum", () => {
  assert.equal(inQuiet(at(14), { from: "13:00", to: "15:00" }), true);
  assert.equal(inQuiet(at(15), { from: "13:00", to: "15:00" }), false);
  assert.equal(inQuiet(at(3), null), false);
  assert.equal(inQuiet(at(3), { from: "03:00", to: "03:00" }), false);
});

const base = { quiet, latestWake: "11:00", wakeHours: 16, strict: true };

test("Güne başla basılmadıysa en geç uyanma saatine kadar özet gitmez", () => {
  assert.equal(notifyAllowed({ ...base, now: at(9), day: null }), false);
  assert.equal(notifyAllowed({ ...base, now: at(10, 59), day: null }), false);
  assert.equal(notifyAllowed({ ...base, now: at(11), day: null }), true);
});

test("Güne başla basıldıysa erken saatte de gider", () => {
  const day = { startMs: at(8, 40), endMs: null };
  assert.equal(notifyAllowed({ ...base, now: at(9), day }), true);
});

test("zamanı kritik bildirimler (strict değil) yalnızca sessiz saate uyar", () => {
  assert.equal(notifyAllowed({ ...base, strict: false, now: at(8), day: null }), true);
  assert.equal(notifyAllowed({ ...base, strict: false, now: at(2), day: null }), false);
});

test("düzensiz uyku: gün açıkken sessiz saatte de gider, gün bitince susar", () => {
  const open = { startMs: at(14), endMs: null };
  // 14:00'te başlayan gün 16 saat sürer; gece 01:00'de hâlâ açık
  const nextDay1 = new Date(2026, 5, 11, 1, 0).getTime();
  assert.equal(notifyAllowed({ ...base, now: nextDay1, day: open }), true);
  const closed = { startMs: at(14), endMs: new Date(2026, 5, 11, 0, 20).getTime() };
  assert.equal(notifyAllowed({ ...base, now: nextDay1, day: closed }), false);
});

test("gün bitmiş, akşam saatinde plan bildirimi gider", () => {
  const closed = { startMs: at(9), endMs: at(20) };
  assert.equal(notifyAllowed({ ...base, now: at(21, 30), day: closed }), true);
});

test("dayActive: başlangıç gelecekteyse ya da süre dolduysa aktif değil", () => {
  assert.equal(dayActive({ startMs: at(15), endMs: null }, at(12), 16), false);
  assert.equal(dayActive({ startMs: at(8), endMs: null }, at(23), 16), true);
  assert.equal(dayActive({ startMs: at(8), endMs: at(10) }, at(12), 16), false);
});
