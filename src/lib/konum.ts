/** Şehir adından koordinat (Open-Meteo'nun ücretsiz, anahtarsız konum araması). Bulunamazsa null. */
export type Konum = { lat: number; lon: number };

export async function sehirKonumu(sehir: string, getir: typeof fetch = fetch): Promise<Konum | null> {
  const ad = sehir.trim();
  if (!ad) return null;
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=${encodeURIComponent(ad)}`;
    const res = await getir(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const r = ((await res.json()) as { results?: { latitude?: number; longitude?: number }[] }).results?.[0];
    return typeof r?.latitude === "number" && typeof r.longitude === "number" ? { lat: r.latitude, lon: r.longitude } : null;
  } catch {
    return null;
  }
}
