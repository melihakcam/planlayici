import test from "node:test";
import assert from "node:assert/strict";
import { sigan, simdikiBosluk } from "./bosluk.ts";
import { MIN } from "./window.ts";

const T = new Date(2026, 11, 7, 12, 0).getTime();

test("12 dakikalık boşluk bulunur, uzun boşluk sayılmaz", () => {
  assert.equal(simdikiBosluk([{ start: T, end: T + 12 * MIN }], T)?.dakika, 12);
  assert.equal(simdikiBosluk([{ start: T, end: T + 120 * MIN }], T), null);
  assert.equal(simdikiBosluk([{ start: T + 60 * MIN, end: T + 80 * MIN }], T), null);
  assert.equal(simdikiBosluk([{ start: T, end: T + 8 * MIN }], T), null);
});

test("yalnızca sığan işler, son tarih ve önceliğe göre", () => {
  const is = (id: string, minutes: number, priority = 4, due: string | null = null) => ({ id, title: id, minutes, priority, due });
  assert.deepEqual(sigan([is("uzun", 30), is("a", 5), is("fatura", 10, 4, "2026-12-08"), is("b", 10, 1)], 12).map((x) => x.id), ["fatura", "b", "a"]);
});
