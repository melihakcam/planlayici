/**
 * Güncellemeden sonraki kuyruk durumu (1: kuyrukta, 0: son tarihi varsa kuyrukta, -1: kuyruktan çıkarılmış).
 * Kuyruktan çıkarılan işin son tarihi değişirse iş yeniden kuyruğa girebilir.
 */
export function kuyrukDurumu(cur: { auto_queue?: number; due: string | null }, patch: { auto_queue?: number; due?: string | null }): number {
  if (patch.auto_queue !== undefined) return Math.sign(Number(patch.auto_queue) || 0);
  const old = Math.sign(Number(cur.auto_queue) || 0);
  const dueChanged = patch.due !== undefined && (patch.due || null) !== (cur.due || null);
  return old < 0 && dueChanged ? 0 : old;
}
