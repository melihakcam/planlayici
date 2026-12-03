import { addDays, all, get, parseYmd, run, ymd } from "./db";
import { getSettings } from "./settings";
import type { DayState } from "./engine/window";

export type DayRow = { date: string; startMs: number; endMs: number | null };

type Raw = { date: string; day_start_ms: number; day_end_ms: number | null };
const toRow = (r: Raw): DayRow => ({ date: r.date, startMs: Number(r.day_start_ms), endMs: r.day_end_ms == null ? null : Number(r.day_end_ms) });

/** Verilen tarih aralığındaki "güne başla" kayıtları (planlama pencereleri için). */
export async function dayStatesBetween(fromMs: number, toMs: number): Promise<Map<string, DayState>> {
  const rows = await all<Raw>("SELECT date, day_start_ms, day_end_ms FROM day_state WHERE user_id = @me AND date >= ? AND date <= ?", [
    ymd(addDays(new Date(fromMs), -1)),
    ymd(new Date(toMs)),
  ]);
  return new Map(rows.map((r) => [r.date, { startMs: Number(r.day_start_ms), endMs: r.day_end_ms == null ? null : Number(r.day_end_ms) }]));
}

/**
 * Şu an geçerli gün kaydı: bugünün kaydı; yoksa (gece yarısından sonra hâlâ uyanıkken)
 * dünün kaydı, penceresi şu anı kapsıyorsa.
 */
export async function getDayState(now: number): Promise<DayRow | null> {
  const wake = (await getSettings()).wakeHours * 3_600_000;
  const today = ymd(new Date(now));
  const t = await get<Raw>("SELECT date, day_start_ms, day_end_ms FROM day_state WHERE user_id = @me AND date = ?", [today]);
  if (t) return toRow(t);
  const y = await get<Raw>("SELECT date, day_start_ms, day_end_ms FROM day_state WHERE user_id = @me AND date = ?", [ymd(addDays(new Date(now), -1))]);
  if (y) {
    const r = toRow(y);
    if (now < (r.endMs ?? r.startMs + wake)) return r;
  }
  return null;
}

export type DayBounds = { date: string; startMs: number; endMs: number; state: DayRow | null };

/**
 * Öznel gün: hâlâ açık bir "güne başla" kaydı varsa (gece yarısından sonra uyanıkken dünün kaydı da olabilir)
 * o kaydın günü, yoksa takvim günü. Sınırlar tarihin gece yarısından başlar; bitiş, gün penceresinin
 * bitişidir (gece yarısını aşıyorsa ertesi güne uzanır).
 */
export async function dayBounds(now: number): Promise<DayBounds> {
  const state = await getDayState(now);
  const date = state?.date ?? ymd(new Date(now));
  const startMs = parseYmd(date).getTime();
  const nextMid = addDays(parseYmd(date), 1).getTime();
  const wake = (await getSettings()).wakeHours * 3_600_000;
  const stateEnd = state ? (state.endMs && state.endMs > state.startMs ? state.endMs : state.startMs + wake) : 0;
  return { date, startMs, endMs: Math.max(nextMid, stateEnd), state };
}

/** Şu anki öznel günün tarihi (YYYY-MM-DD). */
export const subjectiveDate = async (now: number) => (await dayBounds(now)).date;

/** Güne başla: kaydı oluşturur ya da başlangıcı günceller. `endAt` planlanan bitiştir. */
export async function startDay(now: number, opts: { at?: number; endAt?: number | null } = {}): Promise<DayRow> {
  const cur = await getDayState(now);
  // Açık bir gün varken (ör. gece 01:00'de dünün günü) yeni kayıt açılmaz, o kayıt güncellenir; başlangıç
  // açıkça verilmedikçe gerçek başlangıç korunur (pencerenin başı şimdiye kaymaz).
  const at = opts.at && Number.isFinite(opts.at) ? opts.at : cur ? cur.startMs : now;
  const date = cur?.date ?? ymd(new Date(at));
  const end = opts.endAt === undefined ? (cur?.endMs ?? null) : opts.endAt;
  if (end != null && end <= at) throw new Error("Bitiş saati başlangıçtan sonra olmalı");
  await run(
    `INSERT INTO day_state (user_id, date, day_start_ms, day_end_ms) VALUES (@me, ?, ?, ?)
     ON CONFLICT (user_id, date) DO UPDATE SET day_start_ms = excluded.day_start_ms, day_end_ms = excluded.day_end_ms`,
    [date, at, end],
  );
  return { date, startMs: at, endMs: end };
}

/** Günü bitir (ya da planlanan bitişi ayarla). */
export async function endDay(now: number, endAt?: number): Promise<DayRow> {
  const cur = await getDayState(now);
  if (!cur) throw new Error("Önce günü başlat");
  const end = endAt && Number.isFinite(endAt) ? endAt : now;
  if (end <= cur.startMs) throw new Error("Bitiş saati başlangıçtan sonra olmalı");
  await run("UPDATE day_state SET day_end_ms = ? WHERE user_id = @me AND date = ?", [end, cur.date]);
  return { ...cur, endMs: end };
}
