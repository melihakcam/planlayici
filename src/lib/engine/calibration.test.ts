import test from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { estimateMultiplier, adjustEstimate, type HistoryRecord } from "./calibration.ts";

const NOW = "2026-12-03T12:00:00Z";
const rec = (category: string, e: number, a: number, at = "2026-12-01T10:00:00Z"): HistoryRecord => ({ category, estimateMin: e, actualMin: a, at });

test("boş geçmişte genel varsayılan 1.2", () => {
  assert.equal(estimateMultiplier([], "ders", { now: NOW }), 1.2);
});

test("ince veride (kategoride ve genelde < 3) varsayılan", () => {
  assert.equal(estimateMultiplier([rec("ders", 60, 120), rec("ders", 60, 120)], "ders", { now: NOW }), 1.2);
});

test("kategoride 3+ örnek: medyan oran", () => {
  const h = [rec("kod", 60, 90), rec("kod", 60, 90), rec("kod", 60, 120)];
  assert.equal(estimateMultiplier(h, "kod", { now: NOW }), 1.5);
});

test("kategori yetersizse genel medyana düşer", () => {
  const h = [rec("a", 60, 60), rec("b", 60, 60), rec("c", 60, 66), rec("kod", 60, 600)];
  assert.equal(estimateMultiplier(h, "kod", { now: NOW }), 1);
});

test("uç değerler medyanı bozmaz", () => {
  const h = [rec("x", 30, 30), rec("x", 30, 33), rec("x", 30, 36), rec("x", 30, 900)];
  const m = estimateMultiplier(h, "x", { now: NOW });
  assert.ok(m >= 1 && m <= 1.2, String(m));
});

test("0.7–2.5 aralığına kırpılır", () => {
  const hi = [rec("x", 10, 100), rec("x", 10, 100), rec("x", 10, 100)];
  const lo = [rec("x", 100, 10), rec("x", 100, 10), rec("x", 100, 10)];
  assert.equal(estimateMultiplier(hi, "x", { now: NOW }), 2.5);
  assert.equal(estimateMultiplier(lo, "x", { now: NOW }), 0.7);
});

test("yeni kayıtlar eskilerden ağır basar", () => {
  const h = [
    rec("x", 60, 60, "2026-06-01T10:00:00Z"),
    rec("x", 60, 60, "2026-06-02T10:00:00Z"),
    rec("x", 60, 60, "2026-06-03T10:00:00Z"),
    rec("x", 60, 120, "2026-12-01T10:00:00Z"),
    rec("x", 60, 120, "2026-12-02T10:00:00Z"),
  ];
  assert.equal(estimateMultiplier(h, "x", { now: NOW }), 2);
});

test("Türkçe kategori adı büyük/küçük harf duyarsız (I/ı, İ/i)", () => {
  const h = [rec("ISIM", 60, 90), rec("ısım", 60, 90), rec(" Isım ", 60, 90)];
  assert.equal(estimateMultiplier(h, "ısım", { now: NOW }), 1.5);
  const h2 = [rec("İş", 60, 90), rec("iş", 60, 90), rec("İŞ", 60, 90)];
  assert.equal(estimateMultiplier(h2, "iş", { now: NOW }), 1.5);
});

test("geçersiz kayıtlar yok sayılır", () => {
  const h = [rec("x", 0, 30), rec("x", 30, 0), rec("x", NaN, 5), rec("x", 60, 90)];
  assert.equal(estimateMultiplier(h, "x", { now: NOW }), 1.2);
});

test("adjustEstimate 5 dakikaya yuvarlar", () => {
  assert.equal(adjustEstimate(30, 1.2), 35);
  assert.equal(adjustEstimate(45, 1.5), 70);
  assert.equal(adjustEstimate(60, 1), 60);
  assert.equal(adjustEstimate(5, 0.7), 5);
  assert.equal(adjustEstimate(0, 2), 0);
});

// @ts-ignore node dosya uzantısı ister, tsc istemez
import { measuredActual, rawRemaining } from "./calibration.ts";

test("odak verisi yoksa gerçek süre 0 sayılır (kalibrasyona girmez)", () => {
  assert.equal(measuredActual("done", 0), 0);
  assert.equal(measuredActual("partial", 0), 0);
  assert.equal(measuredActual("skipped", 40), 0);
  assert.equal(measuredActual("done", 45), 45);
  // 0 olan kayıt örnek sayılmaz
  assert.equal(estimateMultiplier([rec("kod", 60, 0), rec("kod", 60, 0), rec("kod", 60, 0)], "kod", { now: NOW, fallback: 1 }), 1);
});

test("çarpan kendini beslemez: 1.3'ten sonra ölçülmüş 1.0 oranlar çarpanı 1.0'a indirir", () => {
  const old = [rec("kod", 60, 78, "2026-10-01T10:00:00Z"), rec("kod", 60, 78, "2026-10-02T10:00:00Z"), rec("kod", 60, 78, "2026-10-03T10:00:00Z")];
  assert.equal(estimateMultiplier(old, "kod", { now: NOW }), 1.3);
  const recent = [rec("kod", 60, 60, "2026-12-01T10:00:00Z"), rec("kod", 60, 60, "2026-12-02T10:00:00Z"), rec("kod", 60, 60, "2026-12-02T11:00:00Z"), rec("kod", 60, 60, "2026-12-03T09:00:00Z")];
  const m = estimateMultiplier([...old, ...recent], "kod", { now: NOW });
  assert.ok(m < 1.1, `çarpan düşmedi: ${m}`);
  assert.equal(estimateMultiplier(recent, "kod", { now: NOW }), 1);
});

test("yarım iş: kalan takvim dakikası çarpana bölünerek ham tahmine yazılır", () => {
  assert.equal(rawRemaining(60, 1.5), 40);
  assert.equal(rawRemaining(30, 1), 30);
  assert.equal(rawRemaining(3, 2), 5);
  // ham tahmin tekrar çarpılınca aynı takvim süresine döner
  assert.equal(adjustEstimate(rawRemaining(60, 1.5), 1.5), 60);
});
