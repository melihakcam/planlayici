import test from "node:test";
import assert from "node:assert/strict";
import { selamla } from "./selam.ts";

const at = (h: number, m = 0) => new Date(2026, 11, 6, h, m);

test("gün başlamadıysa saate göre", () => {
  assert.equal(selamla(at(8)), "Günaydın");
  assert.equal(selamla(at(14)), "İyi günler");
  assert.equal(selamla(at(21)), "İyi akşamlar");
  assert.equal(selamla(at(3)), "İyi geceler");
});

test("gün başlatıldıktan sonraki ilk saatlerde günaydın", () => {
  assert.equal(selamla(at(15), at(14).getTime()), "Günaydın");
  assert.equal(selamla(at(8), at(7).getTime()), "Günaydın");
});

test("gün başlayalı çok olduysa saate göre", () => {
  assert.equal(selamla(at(14), at(7).getTime()), "İyi günler");
  assert.equal(selamla(at(20), at(7).getTime()), "İyi akşamlar");
});
