import { addDays, all, parseYmd, ymd } from "./db";
import { computeStreak, type Streak } from "./engine/streak";

export type SeriDurumu = { plan: Streak; close: Streak };

/** Planlama ve gün sonu kapanışı serileri (son 400 gün, yalnızca bu kullanıcı). */
export async function getSeri(): Promise<SeriDurumu> {
  const today = ymd(new Date());
  const from = ymd(addDays(parseYmd(today), -400));
  const rows = await all<{ date: string; planned_at: string | null; closed_at: string | null }>(
    "SELECT date, planned_at, closed_at FROM daily_plans WHERE user_id = @me AND date >= ? AND date <= ? LIMIT 500",
    [from, today],
  );
  return {
    plan: computeStreak(rows.filter((r) => r.planned_at).map((r) => r.date), today),
    close: computeStreak(rows.filter((r) => r.closed_at).map((r) => r.date), today),
  };
}
