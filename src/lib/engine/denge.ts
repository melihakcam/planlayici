/** Haftalık gözden geçirme: sıkışık günleri bulur ve blokları boş günlere taşımayı önerir. Saf işlevler. */
import { dateKey, MIN, STEP, ceilStep, type Slot } from "./window.ts";

export type DengeGunu = { date: string; yukMin: number; sinirMin: number };
export type DengeBlogu = { id: string; title: string; start: number; end: number; priority: number; due: string | null };
export type DengeTasima = { id: string; title: string; from: number; to: number; toEnd: number };

export const sikisik = (g: DengeGunu) => g.yukMin > g.sinirMin * 0.9;

/**
 * Sınırı aşan (%90 üstü) günlerden en düşük öncelikli blokları, sınırın %90'ını aşmayacak ilk uygun güne taşır.
 * Son tarihi geçecek taşıma yapılmaz.
 */
export function dengele(gunler: DengeGunu[], bloklar: DengeBlogu[], bosluklar: Slot[]): DengeTasima[] {
  const yuk = new Map(gunler.map((g) => [g.date, g.yukMin]));
  const bos = [...bosluklar].sort((a, b) => a.start - b.start);
  const out: DengeTasima[] = [];
  for (const g of gunler.filter(sikisik)) {
    const adaylar = bloklar
      .filter((b) => dateKey(new Date(b.start)) === g.date)
      .sort((a, b) => b.priority - a.priority || (b.due ?? "9999").localeCompare(a.due ?? "9999"));
    for (const b of adaylar) {
      if (yuk.get(g.date)! <= g.sinirMin * 0.9) break;
      const len = b.end - b.start;
      const min = len / MIN;
      for (let i = 0; i < bos.length; i++) {
        const start = ceilStep(bos[i].start);
        const gun = dateKey(new Date(start));
        const hedef = gunler.find((x) => x.date === gun);
        if (!hedef || gun === g.date || start + len > bos[i].end) continue;
        if (b.due && gun > b.due) continue;
        if (yuk.get(gun)! + min > hedef.sinirMin * 0.9) continue;
        out.push({ id: b.id, title: b.title, from: b.start, to: start, toEnd: start + len });
        yuk.set(gun, yuk.get(gun)! + min);
        yuk.set(g.date, yuk.get(g.date)! - min);
        const kalan = { start: start + len + STEP, end: bos[i].end };
        bos.splice(i, 1, ...(kalan.end - kalan.start >= STEP ? [kalan] : []));
        break;
      }
    }
  }
  return out;
}
