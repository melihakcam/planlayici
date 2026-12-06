import test from "node:test";
import assert from "node:assert/strict";
import { banaDusenIs, oneriListesi, planOzetParcalari, uykuVardiyaCakismasi } from "./plan-oneri.ts";

const b = (taskId: string, start: string, end: string) => ({ taskId, title: taskId, start, end });

test("Bugün ve takvim aynı öneri listesini kullanır; aynı iş aynı saatte bir kez görünür", () => {
  const kuyruk = { planned: [b("a", "2026-12-07T09:00:00.000Z", "2026-12-07T10:00:00.000Z"), b("c", "2026-12-07T11:00:00.000Z", "2026-12-07T12:00:00.000Z")] };
  const yeniplan = { creates: [b("b", "2026-12-07T13:00:00.000Z", "2026-12-07T14:00:00.000Z")] };
  const yarin = { plannedAt: null, existing: [], planned: [b("a", "2026-12-07T09:00:00.000Z", "2026-12-07T10:00:00.000Z"), b("d", "2026-12-08T09:00:00.000Z", "2026-12-08T10:00:00.000Z")] };
  const l = oneriListesi({ kuyruk, yeniplan, yarin });
  assert.deepEqual(l.map((o) => `${o.kaynak}:${o.taskId}`), ["yeniplan:b", "kuyruk:a", "kuyruk:c", "yarin:d"]);
  assert.equal(new Set(l.map((o) => o.key)).size, l.length);
  // Bugün ekranı yarını vermez; kuyruk ve yeniden plan aynı sırayla gelir
  assert.deepEqual(oneriListesi({ kuyruk, yeniplan }).map((o) => o.taskId), ["b", "a", "c"]);
  // Yarının planı kurulduysa öneri değildir
  assert.equal(oneriListesi({ yarin: { ...yarin, plannedAt: "x" } }).length, 0);
  assert.equal(oneriListesi({}).length, 0);
});

test("uykunun ya da vardiyanın üstüne bırakılan blok yakalanır", () => {
  const sabit = [
    { start: 0, end: 100, tur: "uyku", baslik: "Uyku" },
    { start: 200, end: 300, tur: "ders", baslik: "Ders" },
    { start: 400, end: 500, tur: "vardiya", baslik: "Vardiya" },
  ];
  assert.equal(uykuVardiyaCakismasi(50, 150, sabit)?.tur, "uyku");
  assert.equal(uykuVardiyaCakismasi(100, 200, sabit), null); // uç uca değmek çakışma değil
  assert.equal(uykuVardiyaCakismasi(210, 250, sabit), null); // ders uyarı konusu değil
  assert.equal(uykuVardiyaCakismasi(450, 600, sabit)?.tur, "vardiya");
  // Takvimdeki vardiya etkinliği; taşınan bloğun kendisi sayılmaz
  const ev = [{ id: "v", start: 600, end: 700 }];
  assert.equal(uykuVardiyaCakismasi(650, 680, sabit, ev)?.tur, "vardiya");
  assert.equal(uykuVardiyaCakismasi(650, 680, sabit, ev, "v"), null);
});

test("takvime yalnızca kullanıcının kendi planına giren işler sürüklenir", () => {
  assert.ok(banaDusenIs({ assignee: null, user_id: "m" }, "m"));
  assert.ok(banaDusenIs({ assignee: "ikimiz", user_id: "e" }, "m"));
  assert.ok(banaDusenIs({ assignee: "m", user_id: "e" }, "m"));
  assert.ok(!banaDusenIs({ assignee: "e", user_id: "m" }, "m"));
  assert.ok(!banaDusenIs({ assignee: null, user_id: "e" }, "m"));
  assert.ok(!banaDusenIs({ assignee: null, user_id: "m" }, undefined));
});

test("plan güncelleme özeti", () => {
  const bos = { kaydirilan: 0, yenidenPlanlanan: 0, eklenen: 0, hedefOturum: 0, sigmayan: 0, undoIds: [] };
  assert.deepEqual(planOzetParcalari(bos), []);
  assert.deepEqual(planOzetParcalari({ ...bos, eklenen: 3, sigmayan: 1 }), ["3 blok plana girdi", "1 iş sığmadı"]);
});
