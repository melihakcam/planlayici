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

/** `from` aralıklarından `cut` aralıklarını çıkarır. */
function subtractSlots(from: Slot[], cut: Slot[]): Slot[] {
  let out = from.map((s) => ({ ...s }));
  for (const c of cut) {
    const next: Slot[] = [];
    for (const s of out) {
      if (c.end <= s.start || c.start >= s.end) next.push(s);
      else {
        if (c.start > s.start) next.push({ start: s.start, end: c.start });
        if (c.end < s.end) next.push({ start: c.end, end: s.end });
      }
    }
    out = next;
  }
  return out;
}

/**
 * `anchorMs`: kaydırmanın başlayacağı an (uyanma ya da şimdi, 15 dk'ya yuvarlanmış).
 * `free`: blokların kendisi çıkarıldığında boş olan aralıklar (anchorMs'ten sonrası).
 * Yalnızca anchor'dan önce başlayan bloklar aynı farkla ileri alınır; anchor'dan sonra başlayanlar yerinde kalır
 * ve meşgul sayılır. Çakışma çıkarsa blok sıradaki sığan boşluğa itilir. Sığmayan blok yerinde bırakılır (`unfit`)
 * ve meşgul sayılarak hesap yeniden yapılır; böylece sonuçta hiçbir blok çakışmaz.
 */
export function shiftToWake(i: { blocks: ShiftBlock[]; free: Slot[]; anchorMs: number; bufferMs: number }): { moves: ShiftMove[]; unfit: string[] } {
  const blocks = [...i.blocks].sort((a, b) => a.startMs - b.startMs);
  const movable = blocks.filter((b) => b.startMs < i.anchorMs);
  if (!movable.length) return { moves: [], unfit: [] };
  const free = [...i.free].sort((a, b) => a.start - b.start);
  const stay = new Set<string>(); // yerinde kalacak (sığmayan) bloklar
  for (;;) {
    const moves: ShiftMove[] = [];
    const fixed = blocks.filter((b) => b.startMs >= i.anchorMs || stay.has(b.id));
    const avail = subtractSlots(free, fixed.map((b) => ({ start: b.startMs - i.bufferMs, end: b.endMs + i.bufferMs })));
    const run = movable.filter((b) => !stay.has(b.id));
    const newlyUnfit: string[] = [];
    if (run.length) {
      const delta = i.anchorMs - run[0].startMs;
      let cursor = i.anchorMs;
      for (const b of run) {
        const len = b.endMs - b.startMs;
        const want = Math.max(b.startMs + delta, cursor);
        let placed: number | null = null;
        for (const s of avail) {
          if (s.end <= want) continue;
          const t = ceilStep(Math.max(s.start, want));
          if (t + len <= s.end) {
            placed = t;
            break;
          }
        }
        if (placed === null) {
          newlyUnfit.push(b.id);
          continue;
        }
        cursor = placed + len + i.bufferMs;
        if (Math.abs(placed - b.startMs) >= MIN) moves.push({ id: b.id, fromStart: b.startMs, fromEnd: b.endMs, toStart: placed, toEnd: placed + len });
      }
    }
    if (!newlyUnfit.length) return { moves, unfit: movable.filter((b) => stay.has(b.id)).map((b) => b.id) };
    for (const id of newlyUnfit) stay.add(id);
  }
}
