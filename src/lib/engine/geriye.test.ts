import test from "node:test";
import assert from "node:assert/strict";
import { geriyeDagit, oturumSureleri } from "./geriye.ts";
import { dateKey, MIN } from "./window.ts";

const gun = (g: number, bas = 18, son = 22) => ({ start: new Date(2026, 11, g, bas).getTime(), end: new Date(2026, 11, g, son).getTime() });
const gunler = (list: { start: number }[]) => list.map((o) => Number(dateKey(new Date(o.start)).slice(8)));

test("3 saatlik hazırlık son tarihten geriye, bir gün payla yayılır", () => {
  const r = geriyeDagit({ slots: [7, 8, 9, 10, 11, 12].map((g) => gun(g)), ...oturumSureleri(180), sonTarih: "2026-12-12" });
  assert.deepEqual(gunler(r.oturumlar), [9, 10, 11]);
  assert.equal(r.eksikDk, 0);
  assert.ok(r.oturumlar.every((o) => !o.payda));
});

test("yer yetmezse son gün kullanılır, o da yetmezse eksik bildirilir", () => {
  const r = geriyeDagit({ slots: [gun(11, 18, 19), gun(12, 18, 19)], ...oturumSureleri(180), sonTarih: "2026-12-12" });
  assert.equal(r.oturumlar.length, 2);
  assert.equal(r.oturumlar[1].payda, true);
  assert.equal(r.eksikDk, 60);
});

test("sınavda tekrar oturumu en sona konur", () => {
  const s = oturumSureleri(300, { bolum: 4, tekrar: true });
  assert.equal(s.tekrarDk, 60);
  assert.deepEqual(s.sureler, [60, 60, 60, 60]);
  const r = geriyeDagit({ slots: [7, 8, 9, 10, 11].map((g) => gun(g)), ...s, sonTarih: "2026-12-12" });
  const tekrar = r.oturumlar.find((o) => o.tekrar)!;
  assert.equal(r.oturumlar.at(-1), tekrar);
  assert.equal(r.oturumlar.reduce((a, o) => a + (o.end - o.start) / MIN, 0), 300);
});

test("günlük sınır korunur ve süreler 5 dakikanın katıdır", () => {
  assert.deepEqual(oturumSureleri(216).sureler, [60, 60, 60, 40]);
  const r = geriyeDagit({ slots: [gun(9), gun(10)], sureler: [60, 60, 60], sonTarih: "2026-12-12", sinir: () => 60 * MIN });
  assert.equal(r.oturumlar.length, 2);
  assert.equal(r.eksikDk, 60);
});
