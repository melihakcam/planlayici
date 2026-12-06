import test from "node:test";
import assert from "node:assert/strict";
import { planBandiOzeti, riskHesapla, type RiskGirdisi } from "./risk.ts";

const temel: RiskGirdisi = { gecikmis: 0, bekleyenBlok: 0, yetismeyen: 0, bosDakika: 300, bosMetin: "5 sa" };

test("sakin günde rahat", () => {
  assert.equal(riskHesapla(temel).seviye, "rahat");
});

test("sekiz gecikmiş iş varken gün rahat denmez", () => {
  const r = riskHesapla({ ...temel, gecikmis: 8 });
  assert.notEqual(r.seviye, "rahat");
  assert.equal(r.seviye, "yetismez");
  assert.match(r.metin, /8 gecikmiş/);
});

test("az gecikmiş iş ya da onay bekleyen blok sıkışık sayılır", () => {
  assert.equal(riskHesapla({ ...temel, gecikmis: 2 }).seviye, "sikisik");
  assert.equal(riskHesapla({ ...temel, bekleyenBlok: 24 }).seviye, "sikisik");
});

test("yetişmeyen iş ve aşan kapasite fırtına", () => {
  assert.equal(riskHesapla({ ...temel, yetismeyen: 1 }).seviye, "yetismez");
  assert.equal(riskHesapla({ ...temel, kapasite: "asiri" }).seviye, "yetismez");
  assert.equal(riskHesapla({ ...temel, kapasite: "dolu" }).seviye, "sikisik");
  assert.equal(riskHesapla({ ...temel, bosDakika: 10 }).seviye, "sikisik");
});

test("plan bandı özeti tek cümle, yapılacak yoksa boş", () => {
  const bos = { gecikmis: 0, kayan: 0, kaydirma: 0, bekleyenBlok: 0, hedefAcigi: 0, yetismeyen: 0 };
  assert.equal(planBandiOzeti(bos), "");
  assert.equal(planBandiOzeti({ ...bos, kayan: 3, bekleyenBlok: 24, hedefAcigi: 5 }), "3 iş kaydı, 24 blok bekliyor, hedefte 5 oturum açık");
});
