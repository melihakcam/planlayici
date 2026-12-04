import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { eveningBrief, middayBrief, morningBrief, paceMin } from "./brief.ts";

const t = (h: number, m = 0) => new Date(2026, 5, 10, h, m).getTime();

test("sabah özeti: sabit saatler, boş süre, öncelik, verimli saat, uyarı, ipuçları", () => {
  const b = morningBrief({
    fixed: [
      { title: "Fizik", startMs: t(13), endMs: t(15), kind: "ders" },
      { title: "Mağaza", startMs: t(9), endMs: t(12), kind: "is" },
    ],
    freeMin: 270,
    top: [{ title: "Rapor" }, { title: "Kod" }, { title: "Alışveriş" }, { title: "Dördüncü" }],
    best: { startHour: 10, endHour: 12 },
    capacity: { level: "asiri", messages: ["Bugün en fazla ~4 sa derin iş sığar, 6 sa planladın."] },
    coach: ["Rapor'u 3 kez erteledin.", "Başka ipucu", "Üçüncü ipucu"],
  });
  assert.equal(b.kind, "sabah");
  assert.equal(b.lines[0], "Sabit saatler: İş 09:00–12:00, Ders 13:00–15:00.");
  assert.equal(b.lines[1], "Boş zaman: 4 sa 30 dk.");
  assert.equal(b.lines[2], "Öncelik: Rapor, Kod, Alışveriş.");
  assert.ok(b.lines.includes("En verimli saatlerin 10:00–12:00; derin işi buraya koy."));
  assert.ok(b.lines.some((l) => l.startsWith("Dikkat: Bugün en fazla")));
  assert.equal(b.lines.filter((l) => l.includes("ipucu") || l.includes("erteledin")).length, 2);
  const rows = b.push.body.split("\n");
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => r.length <= 60));
  assert.equal(rows[0], "İş 9–12, Ders 13–15 · boş 4 sa 30 dk");
});

test("sabah özeti: program ve iş yoksa dürüst cümleler, uyarı ve verim satırı çıkmaz", () => {
  const b = morningBrief({ fixed: [], freeMin: 0, top: [], best: null, capacity: { level: "ok", messages: [] }, coach: [] });
  assert.deepEqual(b.lines, ["Bugün sabit bir programın yok.", "Bugün boş zaman kalmadı.", "Bugüne işaretli iş yok; Planla'dan en önemli 3 işi seç."]);
});

test("gün içi: biten, geride/önde, kaydırılanlar", () => {
  const behind = middayBrief({ slot: 1, doneCount: 3, plannedCount: 5, behindMin: 75, aheadMin: 0, moved: ["Rapor"], next: { title: "Kod", startMs: t(14) } });
  assert.equal(behind.title, "Öğlen durumu");
  assert.deepEqual(behind.lines.slice(0, 3), ["Şu ana kadar 3 iş bitti.", "Plan 1 sa 15 dk geride.", "Kaydırılan: Rapor."]);
  assert.equal(behind.push.body.split("\n").length, 2);
  const ahead = middayBrief({ slot: 2, doneCount: 4, plannedCount: 4, behindMin: 0, aheadMin: 30, moved: [], next: null });
  assert.equal(ahead.title, "İkindi durumu");
  assert.ok(ahead.lines.includes("Plan 30 dk önde."));
  const even = middayBrief({ slot: 1, doneCount: 1, plannedCount: 2, behindMin: 5, aheadMin: 0, moved: [], next: null });
  assert.ok(even.lines.includes("Plan yolunda."));
  assert.equal(paceMin({ behindMin: 40, aheadMin: 15 }), 25);
});

test("gün içi: planlı blok ve biten yoksa", () => {
  const b = middayBrief({ slot: 1, doneCount: 0, plannedCount: 0, behindMin: 0, aheadMin: 0, moved: [], next: null });
  assert.deepEqual(b.lines, ["Bugün planlı blok yok."]);
});

test("akşam özeti: biten/devreden, hafta gidişatı, yarın önerisi", () => {
  const b = eveningBrief({
    done: ["A", "B"],
    carried: [{ title: "C", postponed: 1 }],
    trend: { thisRate: 0.75, lastRate: 0.6, thisDone: 9, lastDone: 7 },
    tomorrow: { planned: false, taskCount: 0, plannedMin: 0, overloaded: false },
  });
  assert.equal(b.lines[0], "Bugün 2 iş bitti, 1 iş devretti.");
  assert.ok(b.lines.some((l) => l.includes("Devreden: C.")));
  assert.ok(b.lines.some((l) => l === "Hafta gidişatı: tamamlama %75 (geçen hafta %60), geçen haftadan iyi."));
  assert.equal(b.lines[b.lines.length - 1], "Yarın için plan yok; 1 dakikada kur.");
  assert.equal(b.href, "/planla?sekme=yarin");
  assert.equal(b.push.body, "2 iş bitti, 1 devretti\nYarını planlayalım");
});

test("akşam özeti: yarın planlıysa ve veri yoksa", () => {
  const b = eveningBrief({ done: [], carried: [], trend: null, tomorrow: { planned: true, taskCount: 3, plannedMin: 150, overloaded: false } });
  assert.deepEqual(b.lines, ["Bugün kayıtlı iş yok.", "Yarının planı hazır: 3 iş, 2 sa 30 dk."]);
  assert.equal(b.href, "/");
});

test("akşam özeti: yarın dolu uyarısı ve ilk hafta oranı", () => {
  const b = eveningBrief({
    done: ["A"],
    carried: [],
    trend: { thisRate: 0.5, lastRate: null, thisDone: 2, lastDone: 0 },
    tomorrow: { planned: false, taskCount: 0, plannedMin: 0, overloaded: true },
  });
  assert.ok(b.lines.includes("Bu hafta tamamlama oranın %50."));
  assert.ok(b.lines.some((l) => l.startsWith("Yarın dolu görünüyor")));
});
