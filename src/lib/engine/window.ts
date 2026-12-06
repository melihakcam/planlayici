/**
 * Planlama pencereleri ve sabit iskelet (ders, iş/mesai) — saf işlevler, veritabanına dokunmaz.
 * Tüm saat hesapları çalışan sürecin yerel saatine göre yapılır.
 */
export type Slot = { start: number; end: number };

export const MIN = 60_000;
export const STEP = 15 * MIN;
export const ceilStep = (ms: number) => Math.ceil(ms / STEP) * STEP;

const pad = (n: number) => String(n).padStart(2, "0");
export const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function midnight(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
const plusDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

export function atTime(day: Date, hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(day);
  d.setHours(h, m || 0, 0, 0);
  return d.getTime();
}

export type DayState = { startMs: number; endMs: number | null };

export type WindowInput = {
  fromMs: number;
  days: number;
  /** Haftanın günü (0 = Pazar) için ayarlardaki çalışma saatleri; planlanmayacaksa null */
  fallback: (weekday: number) => { start: string; end: string } | null;
  /** "Güne başla" kayıtları (YYYY-MM-DD → durum) */
  dayStates?: Map<string, DayState>;
  /** Güne başla'dan sonra varsayılan uyanıklık süresi (saat) */
  wakeHours?: number;
  /**
   * Günün uyku sınırları (YYYY-MM-DD → uyanma ve yatmadan önceki son an). Verilirse pencere
   * uyanmadan önce başlamaz ve yatmadan 30 dk önce biter; uyku penceresine iş konmaz.
   */
  sleep?: (date: string) => { wakeMs: number; hardStopMs: number } | null;
};

/**
 * Her gün için planlama penceresi. "Güne başla" basılmış günün penceresi o andan başlar
 * (bitiş: planlanan bitiş; verilmemişse başlangıç + uyanıklık süresi, ama o günün ayarlardaki
 * bitiş saatini aşmaz); basılmamış gün ayarlardaki saatlere düşer. Pencereler sıralı ve çakışmasızdır (gece yarısını aşabilir).
 * Dünün hâlâ açık günü (ör. 13:00'te başlayıp 03:00'te biten, şimdi 01:00) de hesaba katılır: dünün kaydı
 * varsa penceresi şu ana kırpılarak eklenir; dün için ayardaki saatlere düşülmez.
 */
export function planningWindows(inp: WindowInput): Slot[] {
  const wakeMs = (inp.wakeHours ?? 16) * 60 * MIN;
  const first = midnight(new Date(inp.fromMs));
  const out: Slot[] = [];
  let prevEnd = -Infinity;
  for (let i = -1; i < Math.max(1, inp.days); i++) {
    const day = plusDays(first, i);
    const st = inp.dayStates?.get(dateKey(day));
    if (i < 0 && !st) continue;
    let start: number;
    let end: number;
    // Başlatılmış günde, elle bitiş verilmedikçe ayarlardaki bitiş saati üst sınırdır.
    let cap = Infinity;
    if (st) {
      start = st.startMs;
      const planned = st.endMs && st.endMs > st.startMs ? st.endMs : null;
      const w = planned ? null : inp.fallback(day.getDay());
      if (w) cap = atTime(w.end <= w.start ? plusDays(day, 1) : day, w.end);
      end = planned ?? Math.min(st.startMs + wakeMs, cap);
    } else {
      const w = inp.fallback(day.getDay());
      if (!w) continue;
      start = atTime(day, w.start);
      end = atTime(day, w.end);
      if (end <= start) end = atTime(plusDays(day, 1), w.end);
    }
    start = Math.max(start, prevEnd, inp.fromMs);
    const sl = inp.sleep?.(dateKey(day));
    if (sl) {
      start = Math.max(start, sl.wakeMs);
      // Uyanmadan önce açılmış gün kaydında uyanıklık süresi gece saatinden sayılmaz.
      if (st && !st.endMs && st.startMs < sl.wakeMs) end = Math.min(sl.hardStopMs, cap);
      end = Math.min(end, sl.hardStopMs);
    }
    if (end - start < STEP) continue;
    out.push({ start, end });
    prevEnd = end;
  }
  return out;
}

export type CourseLike = { weekday: number; start_time: string; end_time: string };
export type SkeletonInput = {
  fromMs: number;
  toMs: number;
  courses: CourseLike[];
  /** Dönem sınırları; verilmezse dersler her hafta sayılır */
  semesterStart?: string | null;
  semesterEnd?: string | null;
  /** Dersler yapılmayan sınav haftaları */
  skipRanges?: { start: string; end: string }[];
  job?: { days: string; start: string; end: string } | null;
};

/** Sabit iskelet: dönem içindeki dersler ve haftalık iş/mesai bloğu → dolu aralıklar. */
export function skeletonBusy(inp: SkeletonInput): Slot[] {
  const out: Slot[] = [];
  const first = plusDays(midnight(new Date(inp.fromMs)), -1); // dünden sarkan mesai için
  const last = midnight(new Date(inp.toMs));
  for (let d = first; d <= last; d = plusDays(d, 1)) {
    const k = dateKey(d);
    const inTerm = (!inp.semesterStart || k >= inp.semesterStart) && (!inp.semesterEnd || k <= inp.semesterEnd);
    const skipped = (inp.skipRanges ?? []).some((r) => k >= r.start && k <= r.end);
    if (inTerm && !skipped) {
      for (const c of inp.courses) {
        if (c.weekday !== d.getDay()) continue;
        out.push({ start: atTime(d, c.start_time), end: atTime(d, c.end_time) });
      }
    }
    const j = inp.job;
    if (j && j.days.includes(String(d.getDay()))) {
      const start = atTime(d, j.start);
      let end = atTime(d, j.end);
      if (end <= start) end = atTime(plusDays(d, 1), j.end);
      out.push({ start, end });
    }
  }
  return out.filter((b) => b.end > inp.fromMs && b.start < inp.toMs && b.end > b.start);
}

/** Pencerelerden dolu aralıkları (tampon payıyla) çıkarıp boş aralıkları döndürür. */
export function subtractBusy(windows: Slot[], busy: Slot[], bufferMs = 0, minMs = STEP, step = STEP): Slot[] {
  const b = busy.map((x) => ({ start: x.start - bufferMs, end: x.end + bufferMs })).sort((x, y) => x.start - y.start);
  const out: Slot[] = [];
  for (const w of windows) {
    let ws = w.start;
    for (const x of b) {
      if (x.end <= ws || x.start >= w.end) continue;
      if (x.start > ws) out.push({ start: ws, end: x.start });
      ws = Math.max(ws, x.end);
    }
    if (w.end > ws) out.push({ start: ws, end: w.end });
  }
  return out.map((s) => ({ start: Math.ceil(s.start / step) * step, end: s.end })).filter((s) => s.end - s.start >= minMs);
}

export type HourWindow = { startHour: number; hours: number };

/**
 * Bir boşluğun, günün verimli saat pencerelerinden biriyle kesişen ilk `len` ms'lik parçası.
 * Hiçbiri sığmazsa null.
 */
export function clipToHourWindows(slot: Slot, windows: HourWindow[], len: number): Slot | null {
  const base = midnight(new Date(slot.start));
  let best: Slot | null = null;
  for (let off = -1; off <= 1; off++) {
    const day = plusDays(base, off);
    for (const w of windows) {
      const ws = new Date(day).setHours(w.startHour, 0, 0, 0);
      const we = ws + w.hours * 60 * MIN;
      const start = ceilStep(Math.max(slot.start, ws));
      const end = Math.min(slot.end, we);
      if (end - start >= len && (!best || start < best.start)) best = { start, end };
    }
  }
  return best;
}

/** Zaman damgası pencerelerden birinin içinde mi (saat bazında)? */
export function inHourWindows(ms: number, windows: HourWindow[]) {
  const h = new Date(ms).getHours();
  return windows.some((w) => (h - w.startHour + 24) % 24 < w.hours);
}
