import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dakikaAcisi, dalgaYolu, geriSayim, gunBolumu, gunDakikasi, gunParcasi, haftaDagilimi,
  nehirBolumleri, nokta, vurguParcalari, yayYolu,
} from "./zaman.ts";

const t = (s: number, d = 0, gun = 4) => new Date(2026, 11, gun, s, d);

test("açı: 00:00 tepede, 06:00 sağda, 12:00 altta", () => {
  assert.equal(dakikaAcisi(0), 0);
  assert.equal(dakikaAcisi(gunDakikasi(t(6))), 90);
  assert.equal(dakikaAcisi(gunDakikasi(t(12))), 180);
  assert.equal(dakikaAcisi(gunDakikasi(t(18, 30))), 277.5);
  assert.deepEqual(nokta(60, 50, 0), [60, 10]);
  assert.deepEqual(nokta(60, 50, 90), [110, 60]);
});

test("yay: büyük yay bayrağı ve tam tur sınırı", () => {
  assert.match(yayYolu(60, 50, 0, 90), /A 50 50 0 0 1 110 60$/);
  assert.match(yayYolu(60, 50, 0, 270), /A 50 50 0 1 1/);
  assert.doesNotMatch(yayYolu(60, 50, 0, 360), /M 60 10 .* 60 10$/);
});

test("gün parçası gece yarısında kırpılır", () => {
  assert.deepEqual(gunParcasi(t(23, 0, 3), t(7), t(12)), { bas: 0, son: 420 });
  assert.deepEqual(gunParcasi(t(23), t(7, 0, 5), t(12)), { bas: 1380, son: 1440 });
  assert.equal(gunParcasi(t(9, 0, 3), t(10, 0, 3), t(12)), null);
  assert.equal(gunParcasi(t(22, 0, 3), t(0), t(12)), null);
  assert.equal(gunParcasi(t(10), t(10), t(12)), null);
});

test("geri sayım", () => {
  assert.equal(geriSayim(t(13, 30), new Date(2026, 11, 4, 13, 5, 43)), "24:17");
  assert.equal(geriSayim(t(15), t(13)), "120:00");
  assert.equal(geriSayim(t(12), t(13)), "00:00");
});

test("gün bölümü atama", () => {
  assert.equal(gunBolumu(t(0)), "sabah");
  assert.equal(gunBolumu(t(11, 59)), "sabah");
  assert.equal(gunBolumu(t(12)), "ogleden");
  assert.equal(gunBolumu(t(16, 59)), "ogleden");
  assert.equal(gunBolumu(t(17)), "aksam");
});

const oge = (id: string, baslangic: Date, bitis: Date) => ({ id, baslangic, bitis });
const duz = (ogeler: ReturnType<typeof oge>[], simdi: Date) =>
  nehirBolumleri(ogeler, simdi).map((g) => `${g.bolum}:${g.satirlar.map((s) => (s.simdi ? "|" : s.oge.id)).join(",")}`);

test("nehir: şimdi çizgisi süren öğenin üstünde", () => {
  const l = [oge("c", t(16, 30), t(22)), oge("a", t(8, 40), t(11, 30)), oge("b", t(12, 30), t(13, 30))];
  assert.deepEqual(duz(l, t(12, 43)), ["sabah:a", "ogleden:|,b,c"]);
});

test("nehir: sıradaki öğe sonraki bölümdeyse çizgi şimdiki bölümde kalır", () => {
  const l = [oge("a", t(9), t(10)), oge("z", t(22), t(23))];
  assert.deepEqual(duz(l, t(14)), ["sabah:a", "ogleden:|", "aksam:z"]);
  assert.deepEqual(duz([l[0]], t(20)), ["sabah:a", "aksam:|"]);
  assert.deepEqual(duz([], t(8)), ["sabah:|"]);
});

test("nehir: dünden sarkan öğe sabaha düşer", () => {
  assert.deepEqual(duz([oge("u", t(23, 0, 3), t(7))], t(6)), ["sabah:|,u"]);
});

test("dalga yolu sayı üretir", () => {
  assert.equal(dalgaYolu([], 100, 40), "");
  assert.doesNotMatch(dalgaYolu(new Array(24).fill(0), 260, 46), /NaN/);
});

test("vurgu parçaları taşan ve çakışan aralıkları toparlar", () => {
  const p = vurguParcalari("rapor yarın 3 sa", [{ bas: 12, son: 99 }, { bas: 6, son: 11 }, { bas: 8, son: 10 }]);
  assert.deepEqual(p.filter((x) => x.vurgulu).map((x) => x.metin), ["yarın", "3 sa"]);
  assert.equal(p.map((x) => x.metin).join(""), "rapor yarın 3 sa");
});

test("hafta dağılımı pazartesiden başlar", () => {
  const o = (gun: number) => ({ gun: t(0, 0, gun), baslangic: t(18, 0, gun), bitis: t(19, 0, gun) });
  const h = haftaDagilimi([o(9), o(7), o(7), o(15)]);
  assert.equal(h.gunler[0].gun.getDate(), 7);
  assert.deepEqual(h.gunler.map((g) => g.dakika), [120, 0, 60, 0, 0, 0, 0]);
  assert.equal(h.disarida, 1);
});
