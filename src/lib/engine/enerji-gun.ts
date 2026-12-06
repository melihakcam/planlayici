/** Sabah enerji cevabının o günün planına etkisi ve uyku süresiyle ilişkisi. Saf işlevler. */
import type { HourWindow } from "./window.ts";

export const ENERJI = ["zinde", "normal", "yorgun"] as const;
export type Enerji = (typeof ENERJI)[number];
export const ENERJI_ADI: Record<Enerji, string> = { zinde: "Zinde", normal: "Normal", yorgun: "Yorgun" };
const SINIRSIZ_YERINE_DK = 240;

export const enerjiMi = (v: unknown): v is Enerji => ENERJI.includes(v as Enerji);

/** Yorgun günde kapasite %20 düşer; sınır yoksa 4 saat üzerinden hesaplanır. */
export function enerjiSiniri(e: Enerji | null | undefined, maxMs: number | null): number | null {
  if (e !== "yorgun") return maxMs;
  return Math.round((maxMs ?? SINIRSIZ_YERINE_DK * 60_000) * 0.8);
}

/** Derin iş saatleri: yorgunken öğleden sonra, zindeyken sabah da dahil. */
export function enerjiDerin(e: Enerji | null | undefined, derin: HourWindow[]): HourWindow[] {
  if (e === "zinde") return [{ startHour: 8, hours: 4 }, ...derin];
  if (e !== "yorgun") return derin;
  const sonra = derin.filter((w) => w.startHour >= 13);
  return sonra.length ? sonra : [{ startHour: 14, hours: 5 }];
}

/** Yorgun günde derin iş öğleden önceye konmaz. */
export const derinErken = (e: Enerji | null | undefined, startMs: number) => e === "yorgun" && new Date(startMs).getHours() < 12;

/** Cevap başına ortalama uyku (saat). En az 5 cevap birikmeden gösterilmez. */
export function uykuIliskisi(kayitlar: { enerji: Enerji; uykuSaat: number }[]): string | null {
  if (kayitlar.length < 5) return null;
  const parcalar = ENERJI.flatMap((e) => {
    const k = kayitlar.filter((x) => x.enerji === e);
    return k.length ? [`${ENERJI_ADI[e]}: ${(k.reduce((a, x) => a + x.uykuSaat, 0) / k.length).toFixed(1)} sa`] : [];
  });
  return `Uyku süresi ve enerjin: ${parcalar.join(" · ")}`;
}
