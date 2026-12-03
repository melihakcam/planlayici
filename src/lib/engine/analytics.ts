import type { EnergyRecord } from "./energy";

/** Analiz için tek kayıt: bir blok sonucu ya da bloğa bağlı olmayan odak oturumu. */
export type AnalysisRecord = {
  /** ISO başlangıç zamanı */
  start: string;
  /** Planlanan dakika (odak-only kayıtta 0) */
  plannedMin: number;
  /** Gerçekleşen dakika */
  actualMin: number;
  /** Bu bloğun payına düşen tahmin (dk) */
  estimateMin: number;
  outcome: "done" | "partial" | "skipped";
  energy?: "derin" | "hafif";
  projectId?: string | null;
  projectName?: string | null;
  area?: string | null;
  /** Blok kaydı yok, yalnızca odak sayacı */
  focusOnly?: boolean;
};

const H = 3_600_000;
const M = 60_000;
const pad = (n: number) => String(n).padStart(2, "0");

/** Yerel (sabit ofsetli) takvim günü anahtarı: YYYY-MM-DD */
export function dayKey(ms: number, tzOffsetMin = 0): string {
  const d = new Date(ms + tzOffsetMin * M);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Pazartesi = 0 … Pazar = 6 */
export const weekdayIndex = (key: string) => (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;

export function addDaysKey(key: string, n: number): string {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export type DayTotals = { date: string; planned: number; actual: number; done: number; partial: number; skipped: number };

/** `to` dahil, geriye `days` günlük günlük toplamlar (boş günler de gelir). */
export function plannedVsActual(records: AnalysisRecord[], to: string, days: number, tzOffsetMin = 0): DayTotals[] {
  const out: DayTotals[] = [];
  const idx = new Map<string, number>();
  for (let i = days - 1; i >= 0; i--) {
    const date = addDaysKey(to, -i);
    idx.set(date, out.length);
    out.push({ date, planned: 0, actual: 0, done: 0, partial: 0, skipped: 0 });
  }
  for (const r of records) {
    const i = idx.get(dayKey(Date.parse(r.start), tzOffsetMin));
    if (i === undefined) continue;
    const d = out[i];
    d.planned += r.plannedMin;
    // Gösterim: sayaç açılmadan "Bitti" denen blokta ölçülmüş süre yoktur; planlanan süre gösterilir.
    d.actual += !r.focusOnly && r.outcome === "done" ? r.actualMin || r.plannedMin : r.actualMin;
    if (!r.focusOnly) d[r.outcome]++;
  }
  return out;
}

/** Hafta toplamları (pazartesi başlangıçlı); sıra eskiden yeniye. */
export function groupWeeks(days: DayTotals[]): (DayTotals & { weekStart: string })[] {
  const map = new Map<string, DayTotals & { weekStart: string }>();
  for (const d of days) {
    const ws = addDaysKey(d.date, -weekdayIndex(d.date));
    const w = map.get(ws) ?? { date: ws, weekStart: ws, planned: 0, actual: 0, done: 0, partial: 0, skipped: 0 };
    w.planned += d.planned;
    w.actual += d.actual;
    w.done += d.done;
    w.partial += d.partial;
    w.skipped += d.skipped;
    map.set(ws, w);
  }
  return [...map.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/** Biten / (biten + yarım + yapılmayan) oranı; yanıt yoksa null. */
export function completionRate(t: { done: number; partial: number; skipped: number }): number | null {
  const n = t.done + t.partial + t.skipped;
  return n ? t.done / n : null;
}

export type Deviation = { key: string; label: string; estimateMin: number; actualMin: number; ratio: number; n: number };

/**
 * Tahmin sapması: biten bloklarda gerçekleşen / tahmin. 1'in üstü = tahmin kısa kalıyor.
 * Yalnızca tahmini ve süresi olan, "bitti" işaretli bloklar sayılır.
 */
export function estimateDeviation(records: AnalysisRecord[], by: "project" | "area"): Deviation[] {
  const map = new Map<string, Deviation>();
  for (const r of records) {
    if (r.focusOnly || r.outcome !== "done" || !(r.estimateMin > 0) || !(r.actualMin > 0)) continue;
    const key = (by === "project" ? r.projectId : r.area) || "genel";
    const label = by === "project" ? r.projectName || "Projesiz" : key;
    const d = map.get(key) ?? { key, label, estimateMin: 0, actualMin: 0, ratio: 1, n: 0 };
    d.estimateMin += r.estimateMin;
    d.actualMin += r.actualMin;
    d.n++;
    map.set(key, d);
  }
  return [...map.values()]
    .map((d) => ({ ...d, ratio: d.actualMin / d.estimateMin }))
    .sort((a, b) => b.n - a.n || b.actualMin - a.actualMin);
}

export type HeatCell = { minutes: number; success: number };
export type Heatmap = { mode: "saat" | "gun"; cells: HeatCell[][]; totalMin: number };
export type HeatOptions = {
  mode: "saat" | "gun";
  tzOffsetMin?: number;
  /** "gun" kipinde tarih → güne başla zamanı (ms) */
  dayStarts?: Record<string, number>;
  /** Güne başla kaydı olmayan günlerde varsayılan başlangıç saati */
  defaultStartHour?: number;
};

const WEIGHT = { done: 1, partial: 0.5, skipped: 0 } as const;

/**
 * Hafta günü × saat ısı haritası. Her kayıt kapsadığı saatlere dakikası oranında dağılır.
 * "saat" kipinde sütun duvar saati, "gun" kipinde güne başladıktan sonraki saattir (düzensiz uykuda daha anlamlı).
 * success = başarıyla ağırlıklandırılmış dakika (bitti 1, yarım 0.5, yapılmadı 0).
 */
export function heatmap(records: EnergyRecord[], opts: HeatOptions): Heatmap {
  const { mode, tzOffsetMin = 0, dayStarts = {}, defaultStartHour = 8 } = opts;
  const cells: HeatCell[][] = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ minutes: 0, success: 0 })));
  let totalMin = 0;
  const tz = tzOffsetMin * M;

  for (const r of records) {
    const t0 = Date.parse(r.start);
    if (!Number.isFinite(t0) || !(r.minutes > 0)) continue;
    const w = WEIGHT[r.outcome] ?? 0;
    const end = t0 + r.minutes * M;
    let anchor = 0; // saat sınırlarının hizalandığı an (ms, UTC)
    let wd = 0;
    if (mode === "gun") {
      const d = dayKey(t0, tzOffsetMin);
      const cands = [d, addDaysKey(d, -1)]
        .map((k) => ({ k, s: dayStarts[k] }))
        .filter((c) => c.s != null && c.s <= t0 && t0 - c.s < 24 * H)
        .sort((a, b) => b.s - a.s);
      if (cands.length) {
        anchor = cands[0].s;
        wd = weekdayIndex(cands[0].k);
      } else {
        const mid = Math.floor((t0 + tz) / (24 * H)) * 24 * H - tz;
        anchor = mid + defaultStartHour * H;
        if (anchor > t0) anchor -= 24 * H;
        wd = weekdayIndex(dayKey(anchor, tzOffsetMin));
      }
    }
    let cursor = t0;
    while (cursor < end) {
      let k: number;
      let boundary: number;
      let day = wd;
      if (mode === "gun") {
        const rel = Math.floor((cursor - anchor) / H);
        k = Math.min(23, Math.max(0, rel));
        boundary = rel >= 23 ? end : anchor + (rel + 1) * H;
      } else {
        const local = cursor + tz;
        k = ((Math.floor(local / H) % 24) + 24) % 24;
        boundary = (Math.floor(local / H) + 1) * H - tz;
        day = weekdayIndex(dayKey(cursor, tzOffsetMin));
      }
      const sliceEnd = Math.min(end, boundary);
      const min = (sliceEnd - cursor) / M;
      cells[day][k].minutes += min;
      cells[day][k].success += min * w;
      totalMin += min;
      cursor = sliceEnd;
    }
  }
  const round = (n: number) => Math.round(n * 10) / 10;
  return { mode, totalMin: round(totalMin), cells: cells.map((row) => row.map((c) => ({ minutes: round(c.minutes), success: round(c.success) }))) };
}

export type CoachAction = { taskId: string; action: "kucult" | "yeniden" | "yarina" | "birak" };
export type CoachSentence = { id: string; text: string; href?: string; action?: CoachAction };

export type CoachInput = {
  postponed: { id: string; title: string; postponed: number }[];
  /** Alan bazlı sapma (n >= 3 olanlar dikkate alınır) */
  areaDeviation: Deviation[];
  areaLabels?: Record<string, string>;
  /** Verim profilini besleyen kayıt sayısı */
  energySamples: number;
  bestWindow: { startHour: number; endHour: number } | null;
  /** Bu hafta derin iş: planlanan ve biten dakika */
  deep: { plannedMin: number; doneMin: number } | null;
  /** Hedefi olup bu hafta gerisinde kalan projeler */
  behind: { id: string; name: string; doneH: number; goalH: number }[];
};

const hh = (h: number) => `${pad(h)}:00`;
const nf = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

/** Kullanıcının kendi sayılarından 0–6 kısa, somut koç cümlesi. Suçlayıcı dil kullanılmaz. */
export function coachSentences(i: CoachInput, max = 6): CoachSentence[] {
  const out: CoachSentence[] = [];
  for (const p of [...i.postponed].sort((a, b) => b.postponed - a.postponed).slice(0, 2)) {
    if (p.postponed < 3) continue;
    out.push({
      id: `ert-${p.id}`,
      text: `“${p.title}” ${p.postponed} kez ertelendi; küçültmek ister misin?`,
      action: { taskId: p.id, action: "kucult" },
    });
  }
  if (i.bestWindow && i.energySamples >= 6) {
    out.push({
      id: "saat",
      text: `En verimli saatin ${hh(i.bestWindow.startHour)}–${hh(i.bestWindow.endHour)}; derin işi oraya koymak iyi gelebilir.`,
      href: "/planla",
    });
  }
  for (const d of i.areaDeviation.filter((x) => x.n >= 3)) {
    const name = (i.areaLabels?.[d.key] ?? d.label).toLocaleLowerCase("tr");
    if (d.ratio >= 1.25) {
      out.push({ id: `sapma-${d.key}`, text: `Tahminlerin ${name} işlerinde ×${nf(d.ratio)} sürüyor; süreyi biraz geniş vermek işe yarar.`, href: "/istatistik" });
    } else if (d.ratio <= 0.75) {
      out.push({ id: `sapma-${d.key}`, text: `${name} işlerin tahminden hızlı bitiyor (×${nf(d.ratio)}); süreleri kısaltabilirsin.`, href: "/istatistik" });
    }
  }
  if (i.deep && i.deep.plannedMin >= 60) {
    const pct = Math.round((i.deep.doneMin / i.deep.plannedMin) * 100);
    out.push({ id: "derin", text: `Bu hafta derin işin %${Math.min(100, pct)}’i tamamlandı.`, href: "/haftalik" });
  }
  for (const b of i.behind.slice(0, 2)) {
    out.push({
      id: `hedef-${b.id}`,
      text: `${b.name} için bu hafta ${nf(b.doneH)} sa yapıldı, hedef ${nf(b.goalH)} sa; bir blok ayırmak ister misin?`,
      href: "/projeler",
    });
  }
  return out.slice(0, max);
}
