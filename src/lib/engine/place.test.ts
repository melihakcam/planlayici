import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { earliestStart, isWorkTitle, nextChunk, suggestDay } from "./place.ts";

const MIN = 60_000;
const at = (d: number, h: number, mi = 0) => new Date(2026, 11, d, h, mi).getTime();

test("bölme: hiçbir parça 25 dakikadan kısa kalmaz", () => {
  const parts = (total: number) => {
    const out: number[] = [];
    let rest = total * MIN;
    while (rest > 0) {
      const len = nextChunk(rest, 50 * MIN);
      out.push(len / MIN);
      rest -= len;
    }
    return out;
  };
  assert.deepEqual(parts(120), [50, 70]);
  assert.deepEqual(parts(130), [50, 50, 30]);
  assert.deepEqual(parts(40), [40]);
});

test("mola: bloklar arasında tampon, 90 dakikadan sonra uzun mola", () => {
  const win = { start: at(7, 9), end: at(7, 18) };
  const short = [{ start: at(7, 9), end: at(7, 10) }];
  assert.equal(earliestStart(win, 30 * MIN, short, 10 * MIN, 30 * MIN), at(7, 10, 15));
  const long = [{ start: at(7, 9), end: at(7, 10, 30) }];
  assert.equal(earliestStart(win, 30 * MIN, long, 10 * MIN, 30 * MIN), at(7, 11));
});

test("mola: öğleden sonraya konmuş blok sabah boşluğunu kapatmaz", () => {
  const blocks = [{ start: at(7, 14), end: at(7, 15) }];
  assert.equal(earliestStart({ start: at(7, 9), end: at(7, 18) }, 60 * MIN, blocks, 10 * MIN, 15 * MIN), at(7, 9));
});

test("sığmayan iş sonraki güne önerilir, bugüne ve geceye değil", () => {
  const slots = [
    { start: at(7, 20), end: at(7, 23) },
    { start: at(8, 18), end: at(8, 18, 30) },
    { start: at(9, 10), end: at(9, 14) },
  ];
  assert.equal(suggestDay(slots, 120 * MIN, at(8, 0)), "2026-12-09");
  assert.equal(suggestDay(slots, 600 * MIN, at(8, 0)), "2026-12-09");
  assert.equal(suggestDay([], 60 * MIN, at(8, 0)), undefined);
});

test("vardiya adı tanıma", () => {
  for (const t of ["İş", "iş", "Vardiya (akşam)", "MESAİ", "Kafe - İş"]) assert.ok(isWorkTitle(t), t);
  for (const t of ["Diş randevusu", "Listening", "İstatistik dersi", "Alışveriş"]) assert.ok(!isWorkTitle(t), t);
});
