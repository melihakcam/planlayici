import test from "node:test";
import assert from "node:assert/strict";
import { twinLines, type TwinProfile } from "./twin.ts";

const profil = (best: TwinProfile["best"]): TwinProfile => ({
  sleep: Array.from({ length: 7 }, (_, weekday) => ({ weekday, wake: "08:00", bed: "23:30", samples: 3 })),
  best,
  estimates: [],
  completion: { rate: 0.8, done: 8, partial: 0, skipped: 2 },
  postponed: [],
  avgFocusMin: 90,
});

test("her satır dayandığı gün sayısını yazar", () => {
  const l = twinLines(profil({ startHour: 10, endHour: 12 }), { uyku: 12, kayit: 9, odak: 6 });
  assert.ok(l.includes("Genelde 08:00 civarında uyanıyorsun. (12 güne göre)"));
  assert.ok(l.some((x) => x.startsWith("En verimli saatlerin 10:00–12:00.") && x.endsWith("(9 güne göre)")));
});

test("5 günden az veriye dayanan bilgi gösterilmez", () => {
  const l = twinLines(profil({ startHour: 10, endHour: 12 }), { uyku: 4, kayit: 3, odak: 2 });
  assert.deepEqual(l, []);
});

test("uyku saatine düşen verimli saat elenir", () => {
  const l = twinLines(profil({ startHour: 2, endHour: 4 }), { uyku: 10, kayit: 10, odak: 10 });
  assert.ok(!l.some((x) => x.includes("verimli")));
});
