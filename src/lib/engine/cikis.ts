/** Çıkış saati: yol süresi olan ders ve vardiyalardan "ne zaman çıkmalı" hesabı (saf işlevler). */
import { dateKey, MIN, type Slot } from "./window.ts";

/** Yağış beklenirken önerilen ek pay (dk) */
export const YAGIS_PAYI_MIN = 10;

export type CikisTuru = "ders" | "vardiya";
export type Cikis = { kind: CikisTuru; leaveMs: number; startMs: number; rain: boolean };

/**
 * Her günün ilk bloğu için çıkış: başlangıçtan yol süresi kadar önce. Aynı gün içindeki sonraki
 * bloklarda yol olmadığı için hatırlatma da yoktur (gün modelindeki yol tamponuyla aynı kural).
 */
export function cikislar(kind: CikisTuru, blocks: Slot[], travelMin: number): Cikis[] {
  if (!(travelMin > 0)) return [];
  const first = new Map<string, number>();
  for (const b of blocks) {
    const k = dateKey(new Date(b.start));
    first.set(k, Math.min(first.get(k) ?? Infinity, b.start));
  }
  return [...first.values()].sort((a, b) => a - b).map((startMs) => ({ kind, startMs, leaveMs: startMs - travelMin * MIN, rain: false }));
}

/** Yağış beklenen çıkışları erkene alır. Hava bilinmiyorsa (null ya da hata) saat değişmez. */
export async function yagisaGore(list: Cikis[], yagis: (bas: number, bit: number) => Promise<boolean | null>): Promise<Cikis[]> {
  return Promise.all(
    list.map(async (c) => {
      const wet = await yagis(c.leaveMs, c.startMs).catch(() => null);
      return wet ? { ...c, rain: true, leaveMs: c.leaveMs - YAGIS_PAYI_MIN * MIN } : c;
    }),
  );
}

/** Yağış nedeniyle plana eklenen tamponlar */
export const yagisTamponlari = (list: Cikis[]): Slot[] =>
  list.filter((c) => c.rain).map((c) => ({ start: c.leaveMs, end: c.leaveMs + YAGIS_PAYI_MIN * MIN }));

const pad = (n: number) => String(n).padStart(2, "0");
const BIRLER = ["", "de", "de", "te", "te", "te", "da", "de", "de", "da"];
const ONLAR = ["da", "da", "de", "da", "ta", "de"];

/** "07:55'te", "08:40'ta": saatin okunuşuna uyan bulunma eki */
export function saatte(ms: number): string {
  const d = new Date(ms);
  const n = d.getMinutes() || d.getHours();
  const ek = n % 10 ? BIRLER[n % 10] : ONLAR[n / 10];
  return `${pad(d.getHours())}:${pad(d.getMinutes())}'${ek}`;
}

export function cikisMesaji(c: Cikis) {
  const ne = c.kind === "ders" ? "dersin" : "vardiyan";
  const yol = Math.round((c.startMs - c.leaveMs) / MIN) - (c.rain ? YAGIS_PAYI_MIN : 0);
  return {
    title: `${saatte(c.leaveMs)} çık, ${ne} ${saatte(c.startMs)}`,
    body: c.rain ? `Yağış bekleniyor, ${YAGIS_PAYI_MIN} dk erken çıkman önerilir.` : `Yol ${yol} dk.`,
  };
}
