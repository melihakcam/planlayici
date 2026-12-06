/**
 * Gün modeli: uyku, vardiya, ders ve yol sürelerinden günün gerçekten planlanabilir aralıklarını üretir.
 * Saf işlevler; veritabanına ve saat dilimi ayarına dokunmaz, çalışan sürecin yerel saatini kullanır.
 */
import { atTime, dateKey, STEP, type Slot } from "./window.ts";

const MIN = 60_000;
const DAY = 86_400_000;
const HARD_STOP_BEFORE_BED = 30 * MIN;
const MIN_SAMPLES = 3;

export type SleepSettings = { bedtime: string; wake: string };
export type SleepSample = { date: string; startMs: number; endMs: number | null };
export type SleepPlan = {
  date: string;
  wakeMs: number;
  bedMs: number;
  /** Yatmadan önceki son planlanabilir an (varsayılan: 30 dk önce) */
  hardStopMs: number;
  source: "actual" | "learned" | "settings";
  /** Öğrenilen değeri besleyen kayıt sayısı */
  samples: number;
};

const pad = (n: number) => String(n).padStart(2, "0");
const parseDate = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const off = (ms: number) => Math.round(ms / MIN);

/** Sıralı sayıların ortancası; boşsa null. */
export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export type SleepInput = {
  /** YYYY-MM-DD; uyku planı bu gün için (sabah uyanış + gece yatış) */
  date: string;
  samples: SleepSample[];
  settings: SleepSettings;
  /** Bugün "Güne başla"ya basıldıysa gerçek uyanma saati kullanılır */
  todayState?: { startMs: number; endMs: number | null } | null;
  /** Kaç gün geriye bakılacak (varsayılan 28) */
  lookbackDays?: number;
};

/**
 * Günün uyku planı. Uyanma ve yatış saati son 4 haftanın aynı hafta günü kayıtlarının ortancasıdır;
 * yeterli kayıt yoksa ayarlardaki genel saatlere düşer. "Güne başla" basılmışsa uyanma gerçek saattir.
 */
export function estimateSleep(i: SleepInput): SleepPlan {
  const day = parseDate(i.date);
  const weekday = day.getDay();
  const cutoff = dateKey(new Date(day.getTime() - (i.lookbackDays ?? 28) * DAY));
  const same = i.samples.filter((s) => s.date <= i.date && s.date >= cutoff && parseDate(s.date).getDay() === weekday);
  const wakes = same.map((s) => off(s.startMs - parseDate(s.date).getTime()));
  const beds = same.filter((s) => s.endMs != null).map((s) => off(Number(s.endMs) - parseDate(s.date).getTime()));

  const actual = i.todayState && dateKey(new Date(i.todayState.startMs)) === i.date ? i.todayState.startMs : null;
  const learnedWake = median(wakes);
  const learnedBed = median(beds);
  const source: SleepPlan["source"] = actual ? "actual" : learnedWake != null && wakes.length >= MIN_SAMPLES ? "learned" : "settings";
  const wakeMs = actual ?? (learnedWake != null && wakes.length >= MIN_SAMPLES ? atTime(day, `${pad(Math.floor(learnedWake / 60))}:${pad(learnedWake % 60)}`) : atTime(day, i.settings.wake));

  const bedMin = learnedBed != null && beds.length >= MIN_SAMPLES ? learnedBed : off(atTime(day, i.settings.bedtime) - day.getTime());
  let bedMs = day.getTime() + bedMin * MIN;
  // 01:30 gibi gece yarısını geçen yatış, aynı günün değil ertesi günün sabahıdır.
  if (bedMs <= wakeMs) bedMs += DAY;
  const hardStopMs = bedMs - HARD_STOP_BEFORE_BED;
  return { date: i.date, wakeMs, bedMs, hardStopMs, source, samples: source === "learned" ? same.length : 0 };
}

/** Planlama penceresini günün uyku sınırlarına kırpar. Uyku penceresine asla iş konmaz. */
export function clipWindowToSleep(w: Slot, plan: Pick<SleepPlan, "wakeMs" | "hardStopMs">): Slot | null {
  const start = Math.max(w.start, plan.wakeMs);
  const end = Math.min(w.end, plan.hardStopMs);
  return end - start >= STEP ? { start, end } : null;
}

export type Shift = { date?: string | null; days?: string; start: string; end: string };

/** Ayarlardaki tek seferlik vardiyalar; gece yarısını geçenler ertesi güne sarkar. */
export function oneOffShifts(shifts: Shift[], fromMs: number, toMs: number): Slot[] {
  const out: Slot[] = [];
  for (const s of shifts) {
    if (!s.date || !/^\d{4}-\d{2}-\d{2}$/.test(s.date)) continue;
    const d = parseDate(s.date);
    const start = atTime(d, s.start);
    let end = atTime(d, s.end);
    if (end <= start) end = atTime(new Date(d.getTime() + DAY), s.end);
    if (end > fromMs && start < toMs) out.push({ start, end });
  }
  return out;
}

/**
 * Bir grup sabit bloğun (ders/vardiya) başına ve sonuna yol süresi ekler.
 * Aynı gün içindeki ardışık blokların arasına ayrıca yol eklenmez.
 */
export function withTravel(slots: Slot[], travelMin: number): Slot[] {
  if (!(travelMin > 0) || !slots.length) return [];
  const groups = new Map<string, Slot[]>();
  for (const s of [...slots].sort((a, b) => a.start - b.start)) {
    const k = dateKey(new Date(s.start));
    const arr = groups.get(k) ?? [];
    arr.push(s);
    groups.set(k, arr);
  }
  const out: Slot[] = [];
  for (const arr of groups.values()) {
    const first = arr[0];
    const last = arr[arr.length - 1];
    out.push({ start: first.start - travelMin * MIN, end: first.start });
    out.push({ start: last.end, end: last.end + travelMin * MIN });
  }
  return out.filter((s) => s.end > s.start);
}

/** Bir aralığın tamamı ya da bir parçası uyku penceresine giriyor mu? */
export function inSleep(w: Slot, plan: Pick<SleepPlan, "wakeMs" | "hardStopMs">): boolean {
  return w.start < plan.hardStopMs && w.end > plan.wakeMs && (w.start < plan.wakeMs || w.end > plan.hardStopMs);
}
