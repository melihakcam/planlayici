import test from "node:test";
import assert from "node:assert/strict";
import { dengele } from "./denge.ts";

const at = (g: number, h: number) => new Date(2026, 11, g, h).getTime();
const blok = (id: string, g: number, h: number, priority: number, due: string | null = null) => ({ id, title: id, start: at(g, h), end: at(g, h + 1), priority, due });

test("sıkışık günden en düşük öncelikli blok boş güne taşınır", () => {
  const r = dengele(
    [{ date: "2026-12-07", yukMin: 120, sinirMin: 100 }, { date: "2026-12-08", yukMin: 0, sinirMin: 200 }],
    [blok("onemli", 7, 18, 1), blok("onemsiz", 7, 20, 4)],
    [{ start: at(8, 10), end: at(8, 14) }],
  );
  assert.deepEqual(r.map((x) => [x.id, x.to]), [["onemsiz", at(8, 10)]]);
});

test("son tarihi geçecek taşıma yapılmaz", () => {
  const r = dengele(
    [{ date: "2026-12-07", yukMin: 120, sinirMin: 100 }, { date: "2026-12-08", yukMin: 0, sinirMin: 200 }],
    [blok("a", 7, 18, 4, "2026-12-07")],
    [{ start: at(8, 10), end: at(8, 14) }],
  );
  assert.equal(r.length, 0);
});
