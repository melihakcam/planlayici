import test from "node:test";
import assert from "node:assert/strict";
import { siraliKaydedici } from "./otokayit.ts";

test("hızlı yazarken eski değer yeninin üstüne yazılmaz", async () => {
  const sunucu: string[] = [];
  const bekleyenler: (() => void)[] = [];
  let ayni = 0;
  let enCok = 0;
  const k = siraliKaydedici<string>(async (v) => {
    ayni++;
    enCok = Math.max(enCok, ayni);
    await new Promise<void>((r) => bekleyenler.push(r));
    sunucu.push(v);
    ayni--;
  });
  const ilk = k.iste("A");
  k.iste("AB");
  k.iste("ABC");
  assert.ok(k.mesgul());
  // İlk istek yavaş döner; bu arada ikinci istek gönderilmemiş olmalı
  assert.equal(bekleyenler.length, 1);
  bekleyenler.shift()!();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(bekleyenler.length, 1);
  bekleyenler.shift()!();
  await ilk;
  assert.deepEqual(sunucu, ["A", "ABC"]);
  assert.equal(enCok, 1);
  assert.equal(k.mesgul(), false);
});

test("hata sonraki kaydı durdurmaz", async () => {
  const sunucu: number[] = [];
  const hatalar: unknown[] = [];
  const k = siraliKaydedici<number>(async (v) => {
    if (v === 1) throw new Error("ağ");
    sunucu.push(v);
  }, (e) => hatalar.push(e));
  const p = k.iste(1);
  k.iste(2);
  await p;
  assert.deepEqual(sunucu, [2]);
  assert.equal(hatalar.length, 1);
});
