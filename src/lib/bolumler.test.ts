import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { bolumu, BOLUMLER } from "./bolumler.ts";

const ESKI = ["/odak", "/haftalik", "/istatistik", "/projeler", "/aliskanliklar", "/gelen-kutusu", "/planla", "/ders-programi", "/baglantilar"];

test("eski adreslerin hepsi bir bölümün sekmesi ve sayfası duruyor", () => {
  for (const yol of ESKI) {
    assert.ok(BOLUMLER.some((b) => b.sekmeler.some((s) => s.yol === yol) || b.yollar?.includes(yol)), yol);
    assert.ok(existsSync(new URL(`../app${yol}/page.tsx`, import.meta.url)), yol);
  }
});

test("adres doğru bölüme düşer", () => {
  assert.equal(bolumu("/").id, "bugun");
  assert.equal(bolumu("/odak").id, "bugun");
  assert.equal(bolumu("/projeler").id, "gorevler");
  assert.equal(bolumu("/ders-programi").id, "ben");
  assert.equal(bolumu("/takvim").id, "takvim");
});
