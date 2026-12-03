export type EnergyRecord = {
  /** ISO başlangıç zamanı */
  start: string;
  minutes: number;
  outcome: "done" | "partial" | "skipped";
  energy?: "derin" | "hafif";
};

export type EnergyOptions = {
  /** UTC'ye göre dakika farkı (Türkiye için 180). Sabit ofset, yaz saati yok. */
  tzOffsetMin?: number;
  /** Günün başladığı saat (uyanma). Varsayılan eğri buna göre kayar. */
  dayStartHour?: number;
  /** Sadece bu türdeki kayıtlarla profil çıkar. */
  energy?: "derin" | "hafif";
  /** Varsayılan eğriye verilen sanal gözlem süresi (saat). Büyükse veri geç ağır basar. */
  priorHours?: number;
};

/**
 * Günün başlangıcından sonraki saate göre (0 = uyanma saati) varsayılan eğri:
 * başlangıçta düşük, geç sabah zirve, öğleden sonra düşüş, ikinci zirve, akşam sönme.
 */
const CURVE = [0.25, 0.5, 0.8, 0.9, 0.8, 0.6, 0.45, 0.5, 0.7, 0.75, 0.65, 0.5, 0.4, 0.3, 0.2, 0.15, 0.1, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05];

const mod24 = (n: number) => ((n % 24) + 24) % 24;

/** 0–23 saat için varsayılan verim eğrisi (0..1). */
export function defaultEnergyCurve(dayStartHour = 8): number[] {
  const start = mod24(Math.round(dayStartHour));
  return Array.from({ length: 24 }, (_, h) => CURVE[mod24(h - start)]);
}

const OUTCOME_WEIGHT = { done: 1, partial: 0.5, skipped: 0 } as const;

/**
 * Saat başına verim skoru (0..1). Her kayıt kapsadığı saatlere dakikası oranında dağılır;
 * "bitti" = 1, "yarım" = 0.5, "yapılmadı" = 0 sayılır. Veri azsa varsayılan eğri baskındır
 * (Laplace benzeri yumuşatma: (başarı + k*varsayılan) / (süre + k)).
 */
export function energyProfile(records: EnergyRecord[], opts: EnergyOptions = {}): number[] {
  const { tzOffsetMin = 0, dayStartHour = 8, energy, priorHours = 2 } = opts;
  const prior = defaultEnergyCurve(dayStartHour);
  const exposure = new Array<number>(24).fill(0);
  const success = new Array<number>(24).fill(0);

  for (const r of records) {
    if (energy && r.energy !== energy) continue;
    const t0 = Date.parse(r.start);
    if (!Number.isFinite(t0) || !(r.minutes > 0)) continue;
    const w = OUTCOME_WEIGHT[r.outcome] ?? 0;
    const localStart = t0 + tzOffsetMin * 60_000;
    const localEnd = localStart + r.minutes * 60_000;
    let cursor = localStart;
    while (cursor < localEnd) {
      const hourStart = Math.floor(cursor / 3_600_000) * 3_600_000;
      const sliceEnd = Math.min(localEnd, hourStart + 3_600_000);
      const hours = (sliceEnd - cursor) / 3_600_000;
      const h = mod24(Math.floor(cursor / 3_600_000));
      exposure[h] += hours;
      success[h] += hours * w;
      cursor = sliceEnd;
    }
  }

  return prior.map((p, h) => (success[h] + priorHours * p) / (exposure[h] + priorHours));
}

export type Window = { startHour: number; endHour: number; hours: number; score: number };

/**
 * Verilen süre için en verimli, birbiriyle çakışmayan `count` pencere (gece yarısını aşabilir).
 * endHour pencerenin bittiği saattir (dışlayıcı, 0–23).
 */
export function bestWindows(profile: number[], minutes: number, count = 1): Window[] {
  if (profile.length !== 24 || count <= 0) return [];
  const len = Math.min(24, Math.max(1, Math.ceil(minutes / 60)));
  const cands: Window[] = [];
  for (let s = 0; s < 24; s++) {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += profile[(s + i) % 24];
    cands.push({ startHour: s, endHour: (s + len) % 24, hours: len, score: sum / len });
  }
  cands.sort((a, b) => b.score - a.score || a.startHour - b.startHour);
  const used = new Array<boolean>(24).fill(false);
  const picked: Window[] = [];
  for (const c of cands) {
    if (picked.length >= count) break;
    const slots = Array.from({ length: len }, (_, i) => (c.startHour + i) % 24);
    if (slots.some((h) => used[h])) continue;
    slots.forEach((h) => (used[h] = true));
    picked.push(c);
  }
  return picked;
}
