/** Boşluk doldurucu: gün içindeki 10–45 dakikalık aralığa sığan kısa işleri seçer. Saf işlevler. */
import { MIN, type Slot } from "./window.ts";

export const BOSLUK_EN_AZ = 10;
export const BOSLUK_EN_COK = 45;
const YAKIN = 15 * MIN;

/** Şu an süren ya da 15 dakika içinde başlayacak, 10–45 dakikalık boşluk. Başlangıç 5 dakikaya yuvarlanır. */
export function simdikiBosluk(slots: Slot[], now: number): { start: number; end: number; dakika: number } | null {
  for (const s of [...slots].sort((a, b) => a.start - b.start)) {
    if (s.end <= now) continue;
    const start = Math.max(s.start, Math.ceil(now / (5 * MIN)) * 5 * MIN);
    if (start > now + YAKIN) return null;
    const dakika = Math.floor((s.end - start) / MIN);
    if (dakika >= BOSLUK_EN_AZ) return dakika <= BOSLUK_EN_COK ? { start, end: s.end, dakika } : null;
  }
  return null;
}

export type KisaIs = { id: string; title: string; minutes: number; priority: number; due: string | null };

/** Süreye sığan işler: son tarihi yakın, sonra öncelikli, sonra boşluğu daha çok dolduran. */
export function sigan(isler: KisaIs[], dakika: number, adet = 3): KisaIs[] {
  return isler
    .filter((i) => i.minutes <= dakika)
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.priority - b.priority || b.minutes - a.minutes)
    .slice(0, adet);
}
