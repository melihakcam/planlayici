export type HistoryRecord = {
  category: string;
  estimateMin: number;
  actualMin: number;
  /** ISO zaman damgası (kaydın bittiği an) */
  at: string;
};

export type CalibrationOptions = {
  /** Yeni kayıtlar daha ağır sayılır; "şimdi" (test için sabitlenebilir). */
  now?: Date | string | number;
  /** Kategori için gereken en az örnek sayısı. */
  minSamples?: number;
  /** Veri yetersizse kullanılacak genel çarpan. */
  fallback?: number;
  min?: number;
  max?: number;
  /** Ağırlığın yarıya indiği gün sayısı. */
  halfLifeDays?: number;
};

const DAY_MS = 86_400_000;

const norm = (s: string) => s.trim().toLocaleLowerCase("tr");

type Sample = { ratio: number; weight: number };

function toSamples(records: HistoryRecord[], now: number, halfLifeDays: number): Sample[] {
  const out: Sample[] = [];
  for (const r of records) {
    if (!(r.estimateMin > 0) || !(r.actualMin > 0)) continue;
    if (!Number.isFinite(r.estimateMin) || !Number.isFinite(r.actualMin)) continue;
    const t = Date.parse(r.at);
    const ageDays = Number.isFinite(t) ? Math.max(0, (now - t) / DAY_MS) : halfLifeDays;
    out.push({ ratio: r.actualMin / r.estimateMin, weight: Math.pow(0.5, ageDays / halfLifeDays) });
  }
  return out;
}

/** Ağırlıklı medyan: uç değerlere (unutulan sayaç, 10 saatlik kayıt) dayanıklı. */
function weightedMedian(samples: Sample[]): number {
  const sorted = [...samples].sort((a, b) => a.ratio - b.ratio);
  const total = sorted.reduce((s, x) => s + x.weight, 0);
  let acc = 0;
  for (const s of sorted) {
    acc += s.weight;
    if (acc >= total / 2) return s.ratio;
  }
  return sorted[sorted.length - 1].ratio;
}

/**
 * Kategori için "tahmin x çarpan = gerçek süre" çarpanı.
 * Kategoride yeterli örnek yoksa tüm kayıtların çarpanı, o da yoksa `fallback` (1.2).
 */
export function estimateMultiplier(history: HistoryRecord[], category: string, opts: CalibrationOptions = {}): number {
  const { minSamples = 3, fallback = 1.2, min = 0.7, max = 2.5, halfLifeDays = 60 } = opts;
  const now = opts.now === undefined ? Date.now() : new Date(opts.now).getTime();
  const clamp = (x: number) => Math.min(max, Math.max(min, x));

  const all = toSamples(history, now, halfLifeDays);
  const cat = norm(category);
  const own = toSamples(
    history.filter((r) => norm(r.category) === cat),
    now,
    halfLifeDays,
  );
  if (own.length >= minSamples) return clamp(weightedMedian(own));
  if (all.length >= minSamples) return clamp(weightedMedian(all));
  return clamp(fallback);
}

/** Tahmini çarpanla düzeltir ve 5 dakikaya yuvarlar (en az 5). */
export function adjustEstimate(min: number, multiplier: number): number {
  if (!(min > 0)) return 0;
  return Math.max(5, Math.round((min * multiplier) / 5) * 5);
}

/**
 * Blok sonucundan kalibrasyona girecek gerçek süre. Yalnızca ölçülmüş süre (odak sayacı) sayılır:
 * ölçüm yoksa 0 döner ve kayıt kalibrasyona alınmaz. Blok süresi tahmin x çarpan olduğundan onu
 * "gerçek süre" yazmak çarpanı kendi kendine besler.
 */
export function measuredActual(outcome: "done" | "partial" | "skipped", focusMin: number): number {
  if (outcome === "skipped") return 0;
  return focusMin > 0 ? Math.round(focusMin) : 0;
}

/** Takvim dakikası (tahmin x çarpan) cinsinden kalan süreyi ham tahmin birimine çevirir (en az 5). */
export function rawRemaining(calendarMin: number, multiplier: number): number {
  const m = multiplier > 0 ? multiplier : 1;
  return Math.max(5, Math.round(calendarMin / m));
}
