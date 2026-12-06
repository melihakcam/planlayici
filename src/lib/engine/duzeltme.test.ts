import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { elleTasimaNotu, oturumKatkisi } from "./oturum.ts";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { distributeGoals } from "./goals.ts";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { sigmayanOneri } from "./place.ts";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { kuyrukDurumu } from "./kuyruk-durum.ts";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { sablonCikislari, sablonIcerik } from "./sablon.ts";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { zamanVeyaSimdi } from "./zaman-girdi.ts";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { hedefYuzdesi } from "../../components/yeni/zaman.ts";

const at = (h: number, m = 0, d = 7) => new Date(2026, 11, d, h, m).getTime();
const H = 3_600_000;

test("oturum katkısı: yanıtsız biten sayılmaz, süren ve gelecek oturum açık sayılmaz", () => {
  const o = (start: number, outcome: string | null = null) => oturumKatkisi({ start, end: start + H, outcome, actualMin: 20 }, at(12), at(0), at(0, 0, 14));
  assert.deepEqual(o(at(9)), { done: 0, planned: 0 });
  assert.deepEqual(o(at(9), "done"), { done: H, planned: 0 });
  assert.deepEqual(o(at(9), "partial"), { done: H / 3, planned: 0 });
  assert.deepEqual(o(at(11, 30)), { done: H / 2, planned: H / 2 });
  assert.deepEqual(o(at(15)), { done: 0, planned: H });
});

test("yalnızca saati değişen dağıtılmış oturum elle taşınmış sayılır", () => {
  const cur = { series_id: "oturum:p", description: "hedef", start_ms: at(10), end_ms: at(11) };
  assert.equal(elleTasimaNotu(cur, { start_ms: at(10), end_ms: at(11) }), null);
  assert.match(elleTasimaNotu(cur, { start_ms: at(14), end_ms: at(15) })!, /elle/);
  assert.equal(elleTasimaNotu({ ...cur, series_id: null }, { start_ms: at(14), end_ms: at(15) }), null);
});

test("yorgun günde dağıtım kapasiteyi %80'e indirir", () => {
  const i = {
    needs: [{ id: "a", minutes: 600, area: "kisisel" }],
    slots: [{ start: at(9), end: at(22) }],
    best: [{ startHour: 9, hours: 3 }],
    bufferMs: 0,
    longBreakMs: 0,
    dailyMaxMs: 4 * H,
  };
  assert.equal(distributeGoals(i).placed.length, 5);
  assert.equal(distributeGoals({ ...i, energy: new Map([["2026-12-07", "yorgun"]]) }).placed.length, 4);
});

test("son tarih riski olan işe gün önerilmez", () => {
  const i = { eksik: "2 sa", onEk: "", slots: [{ start: at(9, 0, 13), end: at(18, 0, 13) }], needMs: 2 * H, afterMs: at(0, 0, 9) };
  assert.equal(sigmayanOneri({ ...i, risk: true }).suggestedDate, undefined);
  assert.equal(sigmayanOneri({ ...i, risk: false }).suggestedDate, "2026-12-13");
});

test("kuyruk durumu: son tarih değişince çıkarılmış iş döner; açık istek önceliklidir", () => {
  const cur = { auto_queue: -1, due: "2026-12-10" };
  assert.equal(kuyrukDurumu(cur, {}), -1);
  assert.equal(kuyrukDurumu(cur, { due: "2026-12-10" }), -1);
  assert.equal(kuyrukDurumu(cur, { due: "2026-12-11" }), 0);
  assert.equal(kuyrukDurumu(cur, { due: "2026-12-11", auto_queue: -1 }), -1);
  assert.equal(kuyrukDurumu({ auto_queue: 1, due: null }, { due: "2026-12-11" }), 1);
});

test("şablonlu günde eve dönülüp yeniden çıkılan derse de hatırlatma gider", () => {
  const days = new Map([
    ["2026-12-07", sablonIcerik({
      blocks: [
        { kind: "yol", start: "08:00", end: "08:45" },
        { kind: "ders", start: "08:45", end: "10:00" },
        { kind: "ders", start: "10:10", end: "11:00" },
        { kind: "ders", start: "15:00", end: "16:00" },
      ],
    })],
  ]);
  assert.deepEqual(sablonCikislari(days).map((c: any) => [c.leaveMs, c.startMs]), [
    [at(8), at(8, 45)],
    [at(14, 15), at(15)],
  ]);
});

test("odak başlangıcı bozuksa şimdiki zaman yazılır", () => {
  const now = at(12);
  const simdi = new Date(now).toISOString();
  for (const v of ["bozuk", "", undefined, null, 5]) assert.equal(zamanVeyaSimdi(v, now), simdi);
  assert.equal(zamanVeyaSimdi("2026-12-07T09:00:00.000Z", now), "2026-12-07T09:00:00.000Z");
});

test("günlük hedef yüzdesi", () => {
  assert.equal(hedefYuzdesi(undefined), "%0");
  assert.equal(hedefYuzdesi(0.625), "%63");
  assert.equal(hedefYuzdesi(1.4), "%100");
});

test("Bugün ekranı: hedef kutusu var, ayrıntılar geç yüklenir, metin bağlantıları 44 px", () => {
  const oku = (p: string) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
  const page = oku("../../app/page.tsx");
  assert.match(page, /Günlük hedef/);
  assert.match(page, /dynamic\(\(\) => import\("@\/components\/Ayrintilar"\)/);
  assert.match(page, /href="\/planla" className="inline-flex min-h-11/);
  assert.match(oku("../../components/Ayrintilar.tsx"), /href="\/aliskanliklar" className="inline-flex min-h-11/);
});
