/**
 * Yerleştirme kuralları: bölme, mola, sığmayan işe gün önerme ve vardiya adı tanıma. Saf işlevler.
 */
import { ceilStep, dateKey, MIN, type Slot } from "./window.ts";

export const MIN_PART = 25 * MIN;
const LONG_RUN = 90 * MIN;

/** Sıradaki parçanın uzunluğu; geriye 25 dakikadan kısa bir artık kalacaksa o da bu parçaya eklenir. */
export function nextChunk(remaining: number, chunk: number): number {
  const len = Math.min(chunk, remaining);
  return remaining - len > 0 && remaining - len < MIN_PART ? remaining : len;
}

/**
 * Boşluk içinde mola kurallarına uyan en erken başlangıç: bloklar arasında `buffer`, 90 dakikalık kesintisiz
 * çalışmanın ardından `longBreak`. Sığmazsa null.
 */
export function earliestStart(win: Slot, len: number, blocks: Slot[], buffer: number, longBreak: number): number | null {
  const long = Math.max(buffer, longBreak);
  const sorted = [...blocks].sort((a, b) => a.start - b.start);
  // Her bloğun sonunda biriken kesintisiz çalışma (aradaki boşluk uzun moladan kısaysa süre birikir)
  let run = 0;
  let prevEnd = -Infinity;
  const withRun = sorted.map((b) => {
    run = (b.start - prevEnd >= long ? 0 : run) + (b.end - b.start);
    prevEnd = b.end;
    return { ...b, run };
  });
  let start = win.start;
  for (const b of withRun) {
    const after = b.run >= LONG_RUN ? long : buffer;
    const before = len >= LONG_RUN ? long : buffer;
    if (start < b.end + after && start + len + before > b.start) start = ceilStep(b.end + after);
  }
  return start + len <= win.end ? start : null;
}

/**
 * Sığmayan iş için en uygun sonraki gün: `afterMs`'ten sonraki, yeterli boş zamanı olan ilk gün;
 * hiçbiri yetmiyorsa en boş gün.
 */
export function suggestDay(slots: Slot[], needMs: number, afterMs: number): string | undefined {
  const total = new Map<string, number>();
  for (const s of slots) {
    if (s.start < afterMs || s.end - s.start < Math.min(needMs, MIN_PART)) continue;
    const k = dateKey(new Date(s.start));
    total.set(k, (total.get(k) ?? 0) + (s.end - s.start));
  }
  const days = [...total].sort((a, b) => a[0].localeCompare(b[0]));
  return (days.find(([, ms]) => ms >= needMs) ?? [...days].sort((a, b) => b[1] - a[1])[0])?.[0];
}

/** Son tarihine yetişmeyen iş için gün önermek yerine gösterilen seçenek */
export const YETISMEZ_SECENEK = "süreyi azalt ya da önceliği yükselt";

/**
 * Sığmayan işin açıklaması. Son tarihine yetişmeyen işe gün önerilmez (öneri son tarihten sonraya düşerdi).
 */
export function sigmayanOneri(i: { risk: boolean; eksik: string; onEk: string; slots: Slot[]; needMs: number; afterMs: number }): {
  reason: string;
  suggestedDate?: string;
} {
  if (i.risk) return { reason: `son tarihe yetişmez: ${i.eksik} eksik · ${YETISMEZ_SECENEK}` };
  return { reason: `${i.onEk}${i.eksik} eksik zaman`, suggestedDate: suggestDay(i.slots, i.needMs, i.afterMs) };
}

/** Takvim etkinliğinin adı bir iş vardiyasını mı anlatıyor? ("İş", "Vardiya", "Mesai") */
export function isWorkTitle(title: string): boolean {
  return /(^|[^\p{L}])(iş|işte|vardiya\p{L}*|mesai\p{L}*|shift)($|[^\p{L}])/u.test(title.toLocaleLowerCase("tr-TR"));
}
