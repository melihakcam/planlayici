import { addDays, all, run, ymd } from "./db";
import { enerjiMi, type Enerji } from "./engine/enerji-gun";

/** Sabah enerji cevapları (tarih → seviye). */
export async function energyBetween(fromMs: number, toMs: number): Promise<Map<string, Enerji>> {
  const rows = await all<{ date: string; level: string }>("SELECT date, level FROM day_energy WHERE user_id = @me AND date >= ? AND date <= ?", [
    ymd(addDays(new Date(fromMs), -1)),
    ymd(new Date(toMs)),
  ]);
  return new Map(rows.flatMap((r) => (enerjiMi(r.level) ? [[r.date, r.level] as const] : [])));
}

export async function setEnergy(date: string, level: unknown) {
  if (!enerjiMi(level)) throw new Error("Geçersiz enerji seviyesi");
  await run(
    "INSERT INTO day_energy (user_id, date, level) VALUES (@me, ?, ?) ON CONFLICT (user_id, date) DO UPDATE SET level = excluded.level",
    [date, level],
  );
  return level;
}
