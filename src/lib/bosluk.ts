import { all, get } from "./db";
import { sigan, simdikiBosluk, type KisaIs } from "./engine/bosluk";
import { freeSlots, placeBlocks } from "./scheduler";
import { getSettings } from "./settings";
import { ASSIGNED_TO_ME, VISIBLE } from "./visibility";

/** Şu anki kısa boşluk ve ona sığan işler; boşluk yoksa null. */
export async function currentGap(now = Date.now()) {
  const gap = simdikiBosluk(await freeSlots(now, 1, [], { fine: true }), now);
  if (!gap) return null;
  const rows = await all<KisaIs>(
    `SELECT t.id, t.title, t.duration_min AS minutes, t.priority, t.due FROM tasks t
     WHERE t.status = 'todo' AND t.kind IS NULL AND t.duration_min <= ? AND ${VISIBLE} AND ${ASSIGNED_TO_ME}
       AND NOT EXISTS (SELECT 1 FROM events e WHERE e.task_id = t.id AND e.user_id = @me AND e.deleted = 0 AND e.end_ms > ?)
       AND NOT EXISTS (SELECT 1 FROM tasks c WHERE c.parent_id = t.id)`,
    [gap.dakika, now],
  );
  const items = sigan(rows, gap.dakika);
  return items.length ? { ...gap, items } : null;
}

export async function fillGap(taskId: string) {
  const gap = await currentGap();
  const item = gap?.items.find((i) => i.id === taskId);
  if (!gap || !item) throw new Error("Boşluk kapandı; yeniden bak");
  const t = await get<{ id: string }>("SELECT t.id FROM tasks t WHERE t.id = ? AND " + VISIBLE, [taskId]);
  if (!t) throw new Error("Görev bulunamadı");
  const s = await getSettings();
  const minutes = Math.ceil(item.minutes / 5) * 5;
  return placeBlocks([{ taskId, start: gap.start, end: Math.min(gap.end, gap.start + minutes * 60_000), reason: "boşluğa yerleştirildi" }], s.reminderMin);
}
