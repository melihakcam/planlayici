import { addDays, all, parseYmd, ymd } from "./db";
import { computeStreak, type Streak } from "./engine/streak";

export type SeriGunu = { date: string; level: 0 | 1 | 2 };
export type SeriDurumu = { plan: Streak; close: Streak; days: SeriGunu[] };

/** Planlama ve gün sonu kapanışı serileri (son 400 gün, yalnızca bu kullanıcı). */
export async function getSeri(): Promise<SeriDurumu> {
  const today = ymd(new Date());
  const from = ymd(addDays(parseYmd(today), -400));
  const rows = await all<{ date: string; planned_at: string | null; closed_at: string | null }>(
    "SELECT date, planned_at, closed_at FROM daily_plans WHERE user_id = @me AND date >= ? AND date <= ? LIMIT 500",
    [from, today],
  );
  // Tutarlılık haritası için son 16 hafta: 1 = planlandı, 2 = gün kapatıldı
  const days: SeriGunu[] = rows
    .filter((r) => r.date >= ymd(addDays(parseYmd(today), -112)))
    .map((r) => ({ date: r.date, level: (r.closed_at ? 2 : r.planned_at ? 1 : 0) as 0 | 1 | 2 }))
    .filter((d) => d.level > 0);
  return {
    days,
    plan: computeStreak(rows.filter((r) => r.planned_at).map((r) => r.date), today),
    close: computeStreak(rows.filter((r) => r.closed_at).map((r) => r.date), today),
  };
}
