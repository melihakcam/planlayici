/** Gün şablonları: sabit bloklar, kapasite ve derin iş saatleri (saf işlevler). */
import type { Cikis } from "./cikis.ts";
import { trips } from "./daymodel.ts";
import { atTime, dateKey, MIN, type HourWindow, type Slot } from "./window.ts";

export const BLOK_TURLERI = ["yol", "vardiya", "ders", "yemek", "diger"] as const;
export type BlokTuru = (typeof BLOK_TURLERI)[number];
export type SablonBlok = { kind: BlokTuru; start: string; end: string };
export type SablonIcerik = {
  blocks: SablonBlok[];
  /** O güne konacak görev bloklarının üst sınırı (dk); null: ayarlardaki sınır */
  capacityMin: number | null;
  /** Derin iş saatleri (tam saat); boşsa öğrenilen verimli saatler */
  deep: HourWindow[];
};
export type Sablon = SablonIcerik & { id: string; name: string };

export const HAZIR_SABLONLAR: Sablon[] = [
  {
    id: "hazir:vardiya",
    name: "Vardiya günü",
    blocks: [
      { kind: "yol", start: "08:15", end: "09:00" },
      { kind: "vardiya", start: "09:00", end: "17:00" },
      { kind: "yol", start: "17:00", end: "17:45" },
    ],
    capacityMin: 90,
    deep: [{ startHour: 19, hours: 2 }],
  },
  {
    id: "hazir:okul",
    name: "Okul günü",
    blocks: [
      { kind: "yol", start: "08:00", end: "08:45" },
      { kind: "ders", start: "08:45", end: "15:00" },
      { kind: "yol", start: "15:00", end: "15:45" },
      { kind: "yemek", start: "19:00", end: "19:45" },
    ],
    capacityMin: 150,
    deep: [{ startHour: 16, hours: 3 }],
  },
  { id: "hazir:tatil", name: "Tatil", blocks: [{ kind: "yemek", start: "13:00", end: "14:00" }], capacityMin: 240, deep: [{ startHour: 10, hours: 3 }] },
];

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const obj = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;

/** Dışarıdan gelen içeriği doğrular; geçersiz blok ve saatler atılır. */
export function sablonIcerik(raw: unknown): SablonIcerik {
  const r = obj(raw);
  const blocks = (Array.isArray(r.blocks) ? r.blocks : [])
    .map(obj)
    .filter((b) => HM.test(String(b.start)) && HM.test(String(b.end)) && b.start !== b.end)
    .map((b) => ({
      kind: BLOK_TURLERI.includes(b.kind as BlokTuru) ? (b.kind as BlokTuru) : ("diger" as const),
      start: String(b.start),
      end: String(b.end),
    }))
    .slice(0, 20);
  const cap = r.capacityMin === null || r.capacityMin === undefined || r.capacityMin === "" ? null : Number(r.capacityMin);
  const deep = (Array.isArray(r.deep) ? r.deep : [])
    .map(obj)
    .map((w) => ({ startHour: Math.floor(Number(w.startHour)), hours: Math.floor(Number(w.hours)) }))
    .filter((w) => w.startHour >= 0 && w.startHour < 24 && w.hours > 0 && w.hours <= 12)
    .slice(0, 4);
  return { blocks, capacityMin: cap === null || !Number.isFinite(cap) ? null : Math.min(960, Math.max(0, Math.round(cap))), deep };
}

const parseDate = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** Şablon bloğunun o gündeki zaman aralığı; bitiş başlangıçtan önceyse ertesi güne sarkar. */
function aralik(date: string, b: SablonBlok): Slot {
  const day = parseDate(date);
  const start = atTime(day, b.start);
  let end = atTime(day, b.end);
  if (end <= start) {
    const next = new Date(day);
    next.setDate(next.getDate() + 1);
    end = atTime(next, b.end);
  }
  return { start, end };
}

export const sablonDolu = (days: Map<string, SablonIcerik>): Slot[] =>
  [...days].flatMap(([date, s]) => s.blocks.map((b) => aralik(date, b)));

/** Şablon uygulanmış günlerde haftalık düzenden gelen (ders, mesai) bloklar sayılmaz. */
export const sablonsuz = <T extends Slot>(slots: T[], days: Map<string, unknown>): T[] =>
  slots.filter((s) => !days.has(dateKey(new Date(s.start))));

/**
 * Şablonlu günlerde çıkış: her yolculuğun (bkz. `trips`) ilk ders ya da vardiyasından önce. Yol süresi şablondaki
 * "yol" bloklarından gelir; hemen önünde yol bloğu varsa onun başlangıcı, yoksa aynı süre kadar öncesi.
 */
export function sablonCikislari(days: Map<string, SablonIcerik>): Cikis[] {
  const out: Cikis[] = [];
  for (const [date, s] of days) {
    const blocks = s.blocks.map((b) => ({ kind: b.kind, ...aralik(date, b) }));
    const yollar = blocks.filter((b) => b.kind === "yol");
    const travelMin = Math.max(0, ...yollar.map((y) => (y.end - y.start) / MIN));
    if (!travelMin) continue;
    const onunde = (start: number) => yollar.find((y) => y.end <= start && start - y.end <= 15 * MIN);
    for (const kind of ["ders", "vardiya"] as const) {
      const slots = blocks.filter((b) => b.kind === kind).map((b) => ({ start: b.start, end: b.end }));
      for (const t of trips(slots, travelMin)) {
        out.push({ kind, leaveMs: onunde(t.start)?.start ?? t.start - travelMin * MIN, startMs: t.start, rain: false });
      }
    }
  }
  return out.sort((a, b) => a.leaveMs - b.leaveMs);
}

/** O günün görev süresi üst sınırı (ms); null: sınırsız. Şablonda 0 "bu güne iş koyma" demektir. */
export function gunSiniri(s: SablonIcerik | undefined, ayarDk: number): number | null {
  if (s && s.capacityMin !== null) return s.capacityMin * MIN;
  return ayarDk > 0 ? ayarDk * MIN : null;
}

export const derinSaatler = (s: SablonIcerik | undefined, ogrenilen: HourWindow[]): HourWindow[] => (s?.deep.length ? s.deep : ogrenilen);
