import type { Slot } from "./window";

const MIN = 60_000;
const STEP = 15 * MIN;
const ceilStep = (ms: number) => Math.ceil(ms / STEP) * STEP;

/** Uyanma saatine göre kaydırma (saf): planlanan blokların sırası ve aralarındaki boşluk korunur, sabit iskelete çarpmaz. */
export type ShiftBlock = { id: string; startMs: number; endMs: number };
export type ShiftMove = { id: string; fromStart: number; fromEnd: number; toStart: number; toEnd: number };

/** İki aralık listesinin birleşimi (kesişen ve bitişik aralıklar birleştirilir). */
export function unionSlots(a: Slot[], b: Slot[]): Slot[] {
  const all = [...a, ...b].filter((s) => s.end > s.start).sort((x, y) => x.start - y.start);
  const out: Slot[] = [];
  for (const s of all) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
    else out.push({ ...s });
  }
  return out;
}

/**
 * `anchorMs`: kaydırmanın başlayacağı an (uyanma ya da şimdi, 15 dk'ya yuvarlanmış).
 * `free`: blokların kendisi çıkarıldığında boş olan aralıklar (anchorMs'ten sonrası).
 * İlk blok anchor'dan önce başlıyorsa tüm bloklar aynı farkla ileri alınır; çakışma çıkarsa blok, sıradaki
 * sığan boşluğa itilir. Sığmayan blok yerinde bırakılır (`unfit`). Anchor'dan sonra başlayan plan değişmez.
 */
export function shiftToWake(i: { blocks: ShiftBlock[]; free: Slot[]; anchorMs: number; bufferMs: number }): { moves: ShiftMove[]; unfit: string[] } {
  const blocks = [...i.blocks].sort((a, b) => a.startMs - b.startMs);
  const moves: ShiftMove[] = [];
  const unfit: string[] = [];
  if (!blocks.length || blocks[0].startMs >= i.anchorMs) return { moves, unfit };
  const free = [...i.free].sort((a, b) => a.start - b.start);
  const delta = i.anchorMs - blocks[0].startMs;
  let cursor = i.anchorMs;
  for (const b of blocks) {
    const len = b.endMs - b.startMs;
    const want = Math.max(b.startMs + delta, cursor);
    let placed: number | null = null;
    for (const s of free) {
      if (s.end <= want) continue;
      const t = ceilStep(Math.max(s.start, want));
      if (t + len <= s.end) {
        placed = t;
        break;
      }
    }
    if (placed === null) {
      unfit.push(b.id);
      continue;
    }
    cursor = placed + len + i.bufferMs;
    if (Math.abs(placed - b.startMs) >= MIN) moves.push({ id: b.id, fromStart: b.startMs, fromEnd: b.endMs, toStart: placed, toEnd: placed + len });
  }
  return { moves, unfit };
}
