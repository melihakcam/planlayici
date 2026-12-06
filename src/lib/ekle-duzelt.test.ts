import test from "node:test";
import assert from "node:assert/strict";
import { kisiEtiketi, kisiSonucu, listeCozumle } from "./ekle-duzelt.ts";

test("kişi etiketi düzeltilince gönderilen kişi de değişir", () => {
  // Metinde "ikimiz" anlaşıldı, kullanıcı "Benim" seçti
  assert.deepEqual(kisiSonucu("benim", false, "ikimiz"), { ortak: false, ad: null });
  // Metinde "Esma" anlaşıldı, kullanıcı "Benim" seçti: Esma'ya atanmaz
  assert.deepEqual(kisiSonucu("benim", false, "Esma"), { ortak: false, ad: null });
  assert.equal(kisiEtiketi(kisiSonucu("benim", false, "Esma")), "Benim");
  // Ortak saatten açıldı ama kullanıcı Benim'e çevirdi
  assert.deepEqual(kisiSonucu("benim", true, null), { ortak: false, ad: null });
  // Seçim yoksa anlaşılan geçerli
  assert.deepEqual(kisiSonucu(undefined, false, "ikimiz"), { ortak: true, ad: null });
  assert.equal(kisiEtiketi(kisiSonucu(undefined, false, "ikimiz")), "Ortak");
  assert.deepEqual(kisiSonucu(undefined, false, "Esma"), { ortak: false, ad: "Esma" });
  assert.deepEqual(kisiSonucu("ortak", false, "Esma"), { ortak: true, ad: null });
});

test("liste etiketi: seçilen kimlik o listeye gider, metindeki ad eşleşir ya da yeni liste olur", () => {
  const listeler = [
    { id: "11111111-2222-4333-8444-555555555555", name: "Fikir defteri" },
    { id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", name: "Okul" },
  ];
  assert.deepEqual(listeCozumle(listeler, "11111111-2222-4333-8444-555555555555"), { id: "11111111-2222-4333-8444-555555555555" });
  assert.deepEqual(listeCozumle(listeler, "okul"), { id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee" });
  assert.deepEqual(listeCozumle(listeler, "Spor"), { yeniAd: "Spor" });
  // Listede olmayan kimlik ad sanılıp yeni liste açılmaz
  assert.equal(listeCozumle([], "11111111-2222-4333-8444-555555555555"), null);
  assert.equal(listeCozumle(listeler, null), null);
});
