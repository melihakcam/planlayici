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
  source: "actual" | "learned" | "settings" | "manual";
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
  /** Dijital ikizde elle düzeltilen uyku saatleri; öğrenilen değerin önüne geçer */
  override?: { wake?: string; bed?: string };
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

  const learnedWake = median(wakes);
  const learnedBed = median(beds);
  const manualWake = /^([01]\d|2[0-3]):[0-5]\d$/.test(i.override?.wake ?? "") ? i.override!.wake! : null;
  const manualBed = /^([01]\d|2[0-3]):[0-5]\d$/.test(i.override?.bed ?? "") ? i.override!.bed! : null;
  const learned = learnedWake != null && wakes.length >= MIN_SAMPLES;
  const usual = manualWake
    ? atTime(day, manualWake)
    : learned
      ? atTime(day, `${pad(Math.floor(learnedWake / 60))}:${pad(learnedWake % 60)}`)
      : atTime(day, i.settings.wake);
  // Gece 05:00'ten önce ve olağan uyanmadan çok erken basılan "Güne başla" uyanma sayılmaz (hâlâ uyanık kalınmış).
  const started = i.todayState && dateKey(new Date(i.todayState.startMs)) === i.date ? i.todayState.startMs : null;
  const actual = started != null && !(new Date(started).getHours() < 5 && started < usual - 3 * 60 * MIN) ? started : null;
  const source: SleepPlan["source"] = actual ? "actual" : manualWake || manualBed ? "manual" : learned ? "learned" : "settings";
  const wakeMs = actual ?? usual;

  const bedMin = manualBed
    ? off(atTime(day, manualBed) - day.getTime())
    : learnedBed != null && beds.length >= MIN_SAMPLES
      ? learnedBed
      : off(atTime(day, i.settings.bedtime) - day.getTime());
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
 * Evden çıkılıp dönülen her yolculuk: arası eve gidip gelmeye yetmeyen bloklar tek yolculuk sayılır.
 * Yol tamponu ve çıkış hatırlatması aynı gruplamayı kullanır.
 */
export function trips(slots: Slot[], travelMin: number): Slot[] {
  const stay = Math.max(2 * travelMin, 60) * MIN;
  const merged: Slot[] = [];
  for (const s of [...slots].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1];
    if (last && s.start - last.end <= stay) last.end = Math.max(last.end, s.end);
    else merged.push({ ...s });
  }
  return merged;
}

/**
 * Bir grup sabit bloğun (ders/vardiya) başına ve sonuna yol süresi ekler.
 * Ardışık blokların arasına ayrıca yol eklenmez.
 */
export function withTravel(slots: Slot[], travelMin: number): Slot[] {
  if (!(travelMin > 0) || !slots.length) return [];
  return trips(slots, travelMin).flatMap((s) => [
    { start: s.start - travelMin * MIN, end: s.start },
    { start: s.end, end: s.end + travelMin * MIN },
  ]);
}

/** Bir aralığın tamamı ya da bir parçası uyku penceresine giriyor mu? */
export function inSleep(w: Slot, plan: Pick<SleepPlan, "wakeMs" | "hardStopMs">): boolean {
  return w.start < plan.hardStopMs && w.end > plan.wakeMs && (w.start < plan.wakeMs || w.end > plan.hardStopMs);
}
