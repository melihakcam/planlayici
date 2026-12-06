import { all } from "./db";
import { adjustEstimate, bestWindows, energyProfile, estimateMultiplier, type EnergyRecord, type HistoryRecord } from "./engine";
import { twinBest } from "./engine/twin";
import type { HourWindow } from "./engine/window";
import { getDayState } from "./gun";
import { getSettings } from "./settings";
import { VISIBLE } from "./visibility";

/** Kullanıcının geçmişinden öğrenilen: tahmin çarpanları ve saat bazlı verim profili. */
export type Insight = {
  /** Kategori (proje alanı) için tahmin çarpanı; veri yetersizse 1 */
  multiplierFor: (category: string) => number;
  /** Genel çarpan ve bunu besleyen kayıt sayısı */
  overall: { multiplier: number; samples: number };
  profile: number[];
  /** Derin iş için en verimli saat pencereleri */
  best: HourWindow[];
  tzOffsetMin: number;
  dayStartHour: number;
};

/** Sunucu saat dilimi sabit olduğundan (db.ts) çalışan sürecin ofseti kullanılır. */
export const tzOffsetMin = () => -new Date().getTimezoneOffset();

const MIN_SAMPLES = 3;

export async function calibrationHistory(): Promise<HistoryRecord[]> {
  const [outcomes, focus] = await Promise.all([
    all<{ cat: string; estimate_min: number; actual_min: number; created_at: string }>(
      `SELECT COALESCE(p.area, 'genel') AS cat, o.estimate_min, o.actual_min, o.created_at
       FROM block_outcomes o LEFT JOIN tasks t ON t.id = o.task_id LEFT JOIN projects p ON p.id = t.project_id
       WHERE o.user_id = @me AND o.outcome = 'done' AND o.estimate_min > 0 AND o.actual_min > 0`,
    ),
    // Blok kaydı olmayan ama odak sayacıyla çalışılıp biten işler: tahmin ve gerçek süre
    all<{ cat: string; est: number; act: number; at: string }>(
      `SELECT COALESCE(p.area, 'genel') AS cat, t.duration_min AS est, SUM(f.minutes)::int AS act, t.completed_at AS at
       FROM tasks t JOIN focus_sessions f ON f.task_id = t.id AND f.user_id = @me AND f.abandoned = 0
       LEFT JOIN projects p ON p.id = t.project_id
       WHERE t.status = 'done' AND t.completed_at IS NOT NULL AND ${VISIBLE}
         AND NOT EXISTS (SELECT 1 FROM block_outcomes o WHERE o.task_id = t.id AND o.user_id = @me)
       GROUP BY t.id, p.area`,
    ),
  ]);
  return [
    ...outcomes.map((o) => ({ category: o.cat, estimateMin: o.estimate_min, actualMin: o.actual_min, at: o.created_at })),
    ...focus.map((f) => ({ category: f.cat, estimateMin: f.est, actualMin: f.act, at: f.at })),
  ];
}

/** Verim profili için varsayılan geriye bakış (gün). */
export const ENERGY_LOOKBACK_DAYS = 90;

/** `fromMs`'ten sonraki blok sonuçları ve odak oturumları (varsayılan: son 90 gün); süzme sorguda yapılır. */
export async function energyRecords(fromMs: number = Date.now() - ENERGY_LOOKBACK_DAYS * 864e5): Promise<EnergyRecord[]> {
  const [blocks, focus] = await Promise.all([
    all<{ start_ms: number; planned_min: number; actual_min: number; outcome: EnergyRecord["outcome"]; energy: EnergyRecord["energy"]; task_id: string | null }>(
      "SELECT start_ms, planned_min, actual_min, outcome, energy, task_id FROM block_outcomes WHERE user_id = @me AND start_ms >= ?",
      [fromMs],
    ),
    all<{ started_at: string; minutes: number; task_id: string | null; energy: EnergyRecord["energy"] }>(
      `SELECT f.started_at, f.minutes, f.task_id, t.energy FROM focus_sessions f LEFT JOIN tasks t ON t.id = f.task_id
       WHERE f.user_id = @me AND f.abandoned = 0 AND f.started_at >= ?`,
      [new Date(fromMs).toISOString()],
    ),
  ]);
  const out: EnergyRecord[] = blocks.map((b) => ({
    start: new Date(Number(b.start_ms)).toISOString(),
    minutes: b.outcome === "skipped" ? b.planned_min : b.actual_min || b.planned_min,
    outcome: b.outcome,
    energy: b.energy ?? undefined,
  }));
  for (const f of focus) {
    // Odak oturumu zaten bir blok kaydının içindeyse çift sayma.
    const t = Date.parse(f.started_at);
    const inside = blocks.some(
      (b) => b.task_id && b.task_id === f.task_id && t >= Number(b.start_ms) - 30 * 60_000 && t <= Number(b.start_ms) + (b.planned_min + 60) * 60_000,
    );
    if (!inside) out.push({ start: f.started_at, minutes: f.minutes, outcome: "done", energy: f.energy ?? undefined });
  }
  return out;
}

/** `preloaded` verilirse verim kayıtları yeniden çekilmez (aynı istekte bir kez okunur). */
export async function getInsight(preloaded?: EnergyRecord[]): Promise<Insight> {
  const [history, records, s, state] = await Promise.all([
    calibrationHistory(),
    preloaded ?? energyRecords(),
    getSettings(),
    getDayState(Date.now()),
  ]);
  const dayStartHour = state ? new Date(state.startMs).getHours() : Number(s.workStart.split(":")[0]) || 8;
  const tz = tzOffsetMin();
  const profile = energyProfile(records, { tzOffsetMin: tz, dayStartHour });
  const learnedBest = bestWindows(profile, 120, 3).map((w) => ({ startHour: w.startHour, hours: w.hours }));
  const manualBest = twinBest(s.twin);
  const best = manualBest.length ? manualBest : learnedBest;
  const samples = history.filter((h) => h.estimateMin > 0 && h.actualMin > 0).length;
  const opts = { fallback: 1 };
  return {
    multiplierFor: (cat) => {
      const manual = Number(s.twin[`ratio:area:${cat}`]);
      return Number.isFinite(manual) && manual >= 0.5 && manual <= 3 ? manual : estimateMultiplier(history, cat, opts);
    },
    overall: { multiplier: estimateMultiplier(history, "\u0000genel", opts), samples },
    profile,
    best,
    tzOffsetMin: tz,
    dayStartHour,
  };
}

/** UI için: yeterli veri varsa ve anlamlı bir sapma varsa çarpan, yoksa null. */
export const visibleMultiplier = (i: Insight) =>
  i.overall.samples >= MIN_SAMPLES && Math.abs(i.overall.multiplier - 1) >= 0.1 ? { multiplier: i.overall.multiplier, samples: i.overall.samples } : null;

export { adjustEstimate };
