import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { cikislar, cikisMesaji, saatte, yagisaGore, yagisTamponlari } from "./cikis.ts";

const at = (h: number, m = 0, d = 4) => new Date(2026, 2, d, h, m).getTime();

test("her yolculuğun ilk dersi için yol süresi kadar önce çıkılır", () => {
  const list = cikislar("ders", [{ start: at(13), end: at(14) }, { start: at(8, 40), end: at(10) }, { start: at(9, 0, 5), end: at(10, 0, 5) }], 45);
  // 10:00'da biten dersten sonra eve dönülüp 13:00 dersine yeniden çıkılır
  assert.deepEqual(list.map((c) => c.leaveMs), [at(7, 55), at(12, 15), at(8, 15, 5)]);
});

test("ardışık derslerde aradaki derse çıkış hatırlatması yok", () => {
  const list = cikislar("ders", [{ start: at(8, 40), end: at(10, 20) }, { start: at(10, 30), end: at(12, 10) }, { start: at(13), end: at(14) }], 45);
  assert.deepEqual(list.map((c) => c.leaveMs), [at(7, 55)]);
});

test("yol süresi yoksa hatırlatma yok", () => {
  assert.deepEqual(cikislar("vardiya", [{ start: at(9), end: at(17) }], 0), []);
});

test("mesaj çıkış ve başlangıç saatini doğru ekle yazar", () => {
  const [c] = cikislar("ders", [{ start: at(8, 40), end: at(10) }], 45);
  assert.equal(cikisMesaji(c).title, "07:55'te çık, dersin 08:40'ta");
  assert.equal(saatte(at(9)), "09:00'da");
  assert.equal(saatte(at(10)), "10:00'da");
  assert.equal(saatte(at(7, 30)), "07:30'da");
});

test("yağış varsa 10 dk erken çıkılır ve plana tampon eklenir", async () => {
  const base = cikislar("vardiya", [{ start: at(9), end: at(17) }], 30);
  const wet = await yagisaGore(base, async () => true);
  assert.equal(wet[0].leaveMs, at(8, 20));
  assert.deepEqual(yagisTamponlari(wet), [{ start: at(8, 20), end: at(8, 30) }]);
});

test("hava bilinmiyorsa, kuruysa ya da sorgu hata verirse saat değişmez", async () => {
  const base = cikislar("vardiya", [{ start: at(9), end: at(17) }], 30);
  for (const f of [async () => null, async () => false, async () => { throw new Error("x"); }]) {
    const r = await yagisaGore(base, f);
    assert.equal(r[0].leaveMs, at(8, 30));
    assert.deepEqual(yagisTamponlari(r), []);
  }
});
