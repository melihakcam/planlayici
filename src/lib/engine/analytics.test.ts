import test from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { coachSentences, completionRate, dayKey, estimateDeviation, groupWeeks, heatmap, plannedVsActual, weekdayIndex, type AnalysisRecord } from "./analytics.ts";

const rec = (o: Partial<AnalysisRecord> & { start: string }): AnalysisRecord => ({ plannedMin: 60, actualMin: 60, estimateMin: 60, outcome: "done", ...o });

test("gün anahtarı ve hafta günü", () => {
  assert.equal(dayKey(Date.parse("2026-03-02T22:30:00Z"), 180), "2026-03-03");
  assert.equal(weekdayIndex("2026-03-02"), 0); // pazartesi
  assert.equal(weekdayIndex("2026-03-08"), 6);
});

test("planlanan / gerçekleşen günlere dağılır, boş günler gelir", () => {
  const days = plannedVsActual(
    [
      rec({ start: "2026-03-02T09:00:00Z" }),
      rec({ start: "2026-03-02T12:00:00Z", outcome: "skipped", actualMin: 0 }),
      rec({ start: "2026-03-04T09:00:00Z", plannedMin: 0, actualMin: 25, focusOnly: true }),
    ],
    "2026-03-04",
    3,
  );
  assert.deepEqual(days.map((d) => d.date), ["2026-03-02", "2026-03-03", "2026-03-04"]);
  assert.equal(days[0].planned, 120);
  assert.equal(days[0].actual, 60);
  assert.equal(days[0].done, 1);
  assert.equal(days[0].skipped, 1);
  assert.equal(days[1].planned, 0);
  assert.equal(days[2].actual, 25);
  assert.equal(days[2].done, 0, "odak-only kayıt oran sayımına girmez");
  assert.equal(completionRate(days[0]), 0.5);
  assert.equal(completionRate(days[1]), null);
});

test("biten blokta ölçülmüş süre yoksa gösterimde planlanan süre sayılır", () => {
  const days = plannedVsActual(
    [
      rec({ start: "2026-03-02T09:00:00Z", plannedMin: 45, actualMin: 0 }),
      rec({ start: "2026-03-02T11:00:00Z", plannedMin: 60, actualMin: 0, outcome: "partial" }),
      rec({ start: "2026-03-02T13:00:00Z", plannedMin: 30, actualMin: 20 }),
    ],
    "2026-03-02",
    1,
  );
  assert.equal(days[0].actual, 65);
});

test("hafta toplamları pazartesiye göre gruplanır", () => {
  const days = plannedVsActual([rec({ start: "2026-03-01T09:00:00Z" }), rec({ start: "2026-03-02T09:00:00Z" })], "2026-03-08", 8);
  const w = groupWeeks(days);
  assert.equal(w.length, 2);
  assert.equal(w[0].weekStart, "2026-02-23");
  assert.equal(w[0].planned, 60);
  assert.equal(w[1].weekStart, "2026-03-02");
});

test("tahmin sapması yalnızca biten bloklardan, alan bazında", () => {
  const recs = [
    rec({ start: "2026-03-02T09:00:00Z", area: "okul", estimateMin: 30, actualMin: 45 }),
    rec({ start: "2026-03-03T09:00:00Z", area: "okul", estimateMin: 30, actualMin: 39 }),
    rec({ start: "2026-03-03T10:00:00Z", area: "okul", outcome: "partial", estimateMin: 30, actualMin: 90 }),
    rec({ start: "2026-03-04T09:00:00Z", area: "is", estimateMin: 60, actualMin: 60 }),
  ];
  const d = estimateDeviation(recs, "area");
  const okul = d.find((x) => x.key === "okul")!;
  assert.equal(okul.n, 2);
  assert.ok(Math.abs(okul.ratio - 1.4) < 1e-9);
  assert.equal(d.find((x) => x.key === "is")!.ratio, 1);
  assert.deepEqual(estimateDeviation([], "project"), []);
});

test("ısı haritası: saat kipi saatlere dakikası oranında dağıtır", () => {
  // 2026-03-02 pazartesi, UTC+3: 09:30Z = 12:30 yerel, 60 dk -> 12 ve 13. saatlere yarım yarım
  const hm = heatmap([{ start: "2026-03-02T09:30:00Z", minutes: 60, outcome: "done" }], { mode: "saat", tzOffsetMin: 180 });
  assert.equal(hm.cells[0][12].minutes, 30);
  assert.equal(hm.cells[0][13].minutes, 30);
  assert.equal(hm.totalMin, 60);
  const sk = heatmap([{ start: "2026-03-02T09:00:00Z", minutes: 60, outcome: "skipped" }], { mode: "saat", tzOffsetMin: 180 });
  assert.equal(sk.cells[0][12].minutes, 60);
  assert.equal(sk.cells[0][12].success, 0);
});

test("ısı haritası: güne başladıktan sonraki saat kipi (gece yarısını aşan gün)", () => {
  // Pazartesi 11:00 yerelde başladı (08:00Z). Salı 01:00 yerel (22:00Z) = başlangıçtan 14 saat sonra, pazartesi sayılır.
  const start = Date.parse("2026-03-02T08:00:00Z");
  const hm = heatmap([{ start: "2026-03-02T22:00:00Z", minutes: 30, outcome: "done" }], {
    mode: "gun",
    tzOffsetMin: 180,
    dayStarts: { "2026-03-02": start },
  });
  assert.equal(hm.cells[0][14].minutes, 30);
  assert.equal(hm.cells[1].reduce((a, c) => a + c.minutes, 0), 0);
  // kayıt yoksa varsayılan başlangıç saati (08:00 yerel) kullanılır
  const fb = heatmap([{ start: "2026-03-03T07:00:00Z", minutes: 60, outcome: "done" }], { mode: "gun", tzOffsetMin: 180, defaultStartHour: 8 });
  assert.equal(fb.cells[1][2].minutes, 60); // 10:00 yerel = 2. saat, salı
});

const base = { postponed: [], areaDeviation: [], energySamples: 0, bestWindow: null, deep: null, behind: [] };

test("koç cümleleri: veri yoksa boş, veri varsa somut ve eylemli", () => {
  assert.deepEqual(coachSentences(base), []);
  const s = coachSentences({
    ...base,
    postponed: [
      { id: "a", title: "Rapor", postponed: 3 },
      { id: "b", title: "Küçük iş", postponed: 1 },
    ],
    energySamples: 10,
    bestWindow: { startHour: 14, endHour: 16 },
    areaDeviation: [{ key: "okul", label: "okul", estimateMin: 100, actualMin: 140, ratio: 1.4, n: 4 }],
    areaLabels: { okul: "Okul" },
    deep: { plannedMin: 200, doneMin: 60 },
    behind: [{ id: "p", name: "Tez", doneH: 1, goalH: 5 }],
  });
  assert.equal(s[0].action?.action, "kucult");
  assert.match(s[0].text, /3 kez/);
  assert.ok(s.some((x) => x.text.includes("14:00–16:00")));
  assert.ok(s.some((x) => x.text.includes("×1,4") && x.text.includes("okul")));
  assert.ok(s.some((x) => x.text.includes("%30")));
  assert.ok(s.length <= 6);
  assert.equal(coachSentences({ ...base, bestWindow: { startHour: 14, endHour: 16 }, energySamples: 2 }).length, 0, "az veriyle saat önerilmez");
});
