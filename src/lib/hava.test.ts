import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { sehirKonumu, yagisVarMi } from "./hava.ts";

const gercekFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = gercekFetch;
});

function yanit(veri: unknown, durum = 200): Response {
  return new Response(JSON.stringify(veri), { status: durum, headers: { "Content-Type": "application/json" } });
}

type Alanlar = Partial<Record<"precipitation" | "rain" | "snowfall" | "precipitation_probability" | "weather_code", number[]>>;

function hava(zamanlar: number[], alanlar: Alanlar = {}) {
  const sifir = zamanlar.map(() => 0);
  return {
    hourly: {
      time: zamanlar,
      precipitation: alanlar.precipitation ?? sifir,
      rain: alanlar.rain ?? sifir,
      snowfall: alanlar.snowfall ?? sifir,
      precipitation_probability: alanlar.precipitation_probability ?? sifir,
      weather_code: alanlar.weather_code ?? sifir,
    },
  };
}

const BASLANGIC = new Date("2026-06-01T09:00:00Z");
const BITIS = new Date("2026-06-01T12:00:00Z");
const T0 = BASLANGIC.getTime() / 1000;
const SAATLER = [T0 - 3600, T0, T0 + 3600, T0 + 7200, T0 + 10800];

test("yağmur: aralıktaki en yüksek olasılık ve tür", async () => {
  let cagri = 0;
  globalThis.fetch = async () => {
    cagri += 1;
    return yanit(
      hava(SAATLER, {
        precipitation: [0, 1.6, 0.6, 0, 0],
        rain: [0, 1.2, 0.4, 0, 0],
        precipitation_probability: [10, 80, 60, 20, 10],
        weather_code: [1, 61, 61, 3, 3],
      }),
    );
  };
  const sonuc = await yagisVarMi(40.101, 29.101, BASLANGIC, BITIS);
  assert.deepEqual(sonuc, { yagis: true, tur: "yagmur", olasilik: 80 });
  assert.equal(cagri, 1);
});

test("kar: kar kodu ve kar miktarı türü belirler", async () => {
  globalThis.fetch = async () =>
    yanit(
      hava(SAATLER, {
        precipitation: [0, 0.5, 0.2, 0, 0],
        snowfall: [0, 0.5, 0.2, 0, 0],
        precipitation_probability: [0, 70, 40, 0, 0],
        weather_code: [1, 71, 71, 3, 3],
      }),
    );
  assert.deepEqual(await yagisVarMi(40.102, 29.102, BASLANGIC, BITIS), { yagis: true, tur: "kar", olasilik: 70 });
});

test("kuru aralık: eşik altı olasılık yağış sayılmaz", async () => {
  globalThis.fetch = async () => yanit(hava(SAATLER, { precipitation_probability: [0, 40, 30, 0, 0] }));
  assert.deepEqual(await yagisVarMi(40.103, 29.103, BASLANGIC, BITIS), { yagis: false, tur: null, olasilik: 40 });
});

test("saatlik veri bir saat önbelleklenir", async () => {
  let cagri = 0;
  globalThis.fetch = async () => {
    cagri += 1;
    return yanit(hava(SAATLER));
  };
  await yagisVarMi(40.104, 29.104, BASLANGIC, BITIS);
  await yagisVarMi(40.104, 29.104, BASLANGIC, BITIS);
  assert.equal(cagri, 1);
});

test("sunucu hatası ve ağ hatası null döner", async () => {
  globalThis.fetch = async () => yanit({ error: true }, 500);
  assert.equal(await yagisVarMi(40.105, 29.105, BASLANGIC, BITIS), null);

  globalThis.fetch = async () => {
    throw new Error("ağ yok");
  };
  assert.equal(await yagisVarMi(40.106, 29.106, BASLANGIC, BITIS), null);
});

test("geçersiz aralık istek göndermeden null döner", async () => {
  let cagri = 0;
  globalThis.fetch = async () => {
    cagri += 1;
    return yanit(hava(SAATLER));
  };
  assert.equal(await yagisVarMi(Number.NaN, 29.107, BASLANGIC, BITIS), null);
  assert.equal(await yagisVarMi(40.107, 29.107, BITIS, BASLANGIC), null);
  assert.equal(cagri, 0);
});

test("şehir konumu: geocoding sonucu ve hata durumu", async () => {
  globalThis.fetch = async () =>
    yanit({ results: [{ latitude: 41.0082, longitude: 28.9784, name: "İstanbul" }] });
  assert.deepEqual(await sehirKonumu("istanbul"), { lat: 41.0082, lon: 28.9784, ad: "İstanbul" });

  globalThis.fetch = async () => yanit({ error: true }, 500);
  assert.equal(await sehirKonumu("istanbul"), null);

  assert.equal(await sehirKonumu("   "), null);
});
