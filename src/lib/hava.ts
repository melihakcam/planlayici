export type YagisTuru = "yagmur" | "kar";

export type YagisDurumu = {
  yagis: boolean;
  tur: YagisTuru | null;
  olasilik: number;
};

export type SehirKonumu = {
  lat: number;
  lon: number;
  ad: string;
};

type SaatlikVeri = {
  time?: number[];
  precipitation?: number[];
  rain?: number[];
  snowfall?: number[];
  precipitation_probability?: number[];
  weather_code?: number[];
};

type HavaYaniti = { hourly?: SaatlikVeri };

type KonumYaniti = {
  results?: {
    latitude?: number;
    longitude?: number;
    name?: string;
  }[];
};

const ZAMAN_ASIMI_MS = 5000;
const ONBELLEK_MS = 60 * 60 * 1000;
const onbellek = new Map<string, { at: number; veri: SaatlikVeri }>();

const KAR_KODLARI = new Set([71, 73, 75, 77, 85, 86]);
const YAGMUR_KODLARI = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);

function gunMetni(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function getirJson(adres: string): Promise<unknown> {
  const denetleyici = new AbortController();
  const zamanlayici = setTimeout(() => denetleyici.abort(), ZAMAN_ASIMI_MS);
  try {
    const yanit = await fetch(adres, { signal: denetleyici.signal, cache: "no-store" });
    if (!yanit.ok) return null;
    return await yanit.json();
  } catch {
    return null;
  } finally {
    clearTimeout(zamanlayici);
  }
}

async function saatlikVeri(lat: number, lon: number, baslangic: Date, bitis: Date): Promise<SaatlikVeri | null> {
  const ilkGun = gunMetni(baslangic);
  const sonGun = gunMetni(bitis);
  const anahtar = `${lat.toFixed(3)},${lon.toFixed(3)},${ilkGun},${sonGun}`;
  const simdi = Date.now();
  const kayit = onbellek.get(anahtar);
  if (kayit && simdi - kayit.at < ONBELLEK_MS) return kayit.veri;

  const adres = new URL("https://api.open-meteo.com/v1/forecast");
  adres.searchParams.set("latitude", String(lat));
  adres.searchParams.set("longitude", String(lon));
  adres.searchParams.set("hourly", "precipitation,rain,snowfall,precipitation_probability,weather_code");
  adres.searchParams.set("timeformat", "unixtime");
  adres.searchParams.set("start_date", ilkGun);
  adres.searchParams.set("end_date", sonGun);
  adres.searchParams.set("timezone", "auto");

  const ham = await getirJson(adres.toString());
  if (!ham || typeof ham !== "object") return null;
  const veri = (ham as HavaYaniti).hourly;
  if (!veri || !Array.isArray(veri.time)) return null;
  onbellek.set(anahtar, { at: simdi, veri });
  return veri;
}

export async function yagisVarMi(lat: number, lon: number, baslangic: Date, bitis: Date): Promise<YagisDurumu | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (!(baslangic instanceof Date) || !(bitis instanceof Date)) return null;
  const bas = baslangic.getTime();
  const son = bitis.getTime();
  if (!Number.isFinite(bas) || !Number.isFinite(son) || son < bas) return null;

  const veri = await saatlikVeri(lat, lon, baslangic, bitis);
  if (!veri?.time) return null;

  const basSn = bas / 1000;
  const sonSn = son / 1000;
  let olasilik = 0;
  let yagisMm = 0;
  let yagmurMm = 0;
  let karCm = 0;
  let karKodu = false;
  let yagmurKodu = false;

  for (let i = 0; i < veri.time.length; i++) {
    const t = veri.time[i];
    if (typeof t !== "number" || t < basSn || t > sonSn) continue;
    olasilik = Math.max(olasilik, veri.precipitation_probability?.[i] ?? 0);
    yagisMm += veri.precipitation?.[i] ?? 0;
    yagmurMm += veri.rain?.[i] ?? 0;
    karCm += veri.snowfall?.[i] ?? 0;
    const kod = veri.weather_code?.[i];
    if (typeof kod === "number") {
      if (KAR_KODLARI.has(kod)) karKodu = true;
      if (YAGMUR_KODLARI.has(kod)) yagmurKodu = true;
    }
  }

  const kar = karCm > 0 || karKodu;
  const yagmur = yagmurMm > 0 || yagisMm > 0 || yagmurKodu;
  const yagis = kar || yagmur || olasilik >= 50;
  const tur: YagisTuru | null = !yagis ? null : kar ? "kar" : "yagmur";
  return { yagis, tur, olasilik: Math.round(olasilik) };
}

export async function sehirKonumu(sehir: string): Promise<SehirKonumu | null> {
  const ad = sehir.trim();
  if (!ad) return null;

  const adres = new URL("https://geocoding-api.open-meteo.com/v1/search");
  adres.searchParams.set("name", ad);
  adres.searchParams.set("count", "1");
  adres.searchParams.set("language", "tr");
  adres.searchParams.set("format", "json");

  const ham = await getirJson(adres.toString());
  if (!ham || typeof ham !== "object") return null;
  const ilk = (ham as KonumYaniti).results?.[0];
  if (!ilk || typeof ilk.latitude !== "number" || typeof ilk.longitude !== "number") return null;
  return { lat: ilk.latitude, lon: ilk.longitude, ad: ilk.name || ad };
}
