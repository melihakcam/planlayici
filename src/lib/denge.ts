import { addDays, all, parseYmd, ymd } from "./db";
import { dengele, sikisik, type DengeBlogu, type DengeGunu } from "./engine/denge";
import { enerjiSiniri } from "./engine/enerji-gun";
import { gunSiniri } from "./engine/sablon";
import { emptySnapshot } from "./engine/undo";
import { energyBetween } from "./enerji";
import { updateEvent } from "./events";
import { freeSlots } from "./scheduler";
import { templateDays } from "./sablonlar";
import { getSettings } from "./settings";
import { saveUndo } from "./undo";

/** Yarından başlayan 7 günün yükü, sıkışık günler ve önerilen taşımalar. */
export async function weekBalance() {
  const s = await getSettings();
  const first = addDays(parseYmd(ymd(new Date())), 1);
  const from = first.getTime();
  const to = addDays(first, 7).getTime();
  const [slots, blocks, templates, energy] = await Promise.all([
    freeSlots(from, 7),
    all<DengeBlogu>(
      `SELECT e.id, e.title, e.start_ms AS start, e.end_ms AS "end", t.priority, t.due FROM events e JOIN tasks t ON t.id = e.task_id
       WHERE e.user_id = @me AND e.deleted = 0 AND e.auto_plan = 1 AND t.status = 'todo' AND e.start_ms >= ? AND e.start_ms < ?`,
      [from, to],
    ),
    templateDays(from, to),
    energyBetween(from, to),
  ]);
  const list = blocks.map((b) => ({ ...b, start: Number(b.start), end: Number(b.end) }));
  const days: DengeGunu[] = Array.from({ length: 7 }, (_, i) => {
    const date = ymd(addDays(first, i));
    const sum = (xs: { start: number; end: number }[]) => xs.filter((x) => ymd(new Date(x.start)) === date).reduce((a, x) => a + (x.end - x.start), 0) / 60_000;
    const yukMin = Math.round(sum(list));
    const open = yukMin + Math.round(sum(slots));
    const max = enerjiSiniri(energy.get(date), gunSiniri(templates.get(date), s.dailyMaxMinutes));
    return { date, yukMin, sinirMin: max === null ? open : Math.min(open, max / 60_000) };
  });
  return { days: days.map((d) => ({ ...d, crowded: sikisik(d) && d.yukMin > 0 })), moves: dengele(days, list, slots) };
}

export async function applyBalance() {
  const { moves } = await weekBalance();
  const snap = emptySnapshot("denge", `${moves.length} blok daha boş günlere taşındı`);
  for (const m of moves) {
    await updateEvent(m.id, { start: new Date(m.to).toISOString(), end: new Date(m.toEnd).toISOString() });
    snap.moved.push({ id: m.id, fromStartMs: m.from, fromEndMs: m.from + (m.toEnd - m.to), toStartMs: m.to, toEndMs: m.toEnd });
  }
  return { moved: moves.length, undoId: moves.length ? await saveUndo(snap) : undefined };
}
