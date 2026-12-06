/** Yeniden plan önerisi: kayan blokları ve yeni yerleşimi görev bazında tek öneride toplar (saf). */
export type MissedBlock = { eventId: string; taskId: string; title: string; startMs: number; endMs: number; hasOutcome: boolean };
export type PlacedBlock = { taskId: string; title: string; start: string; end: string; part?: string; reason?: string };
export type Unplaced = { taskId: string; title: string; minutesLeft: number };

export type ReplanProposal = {
  /** Görev başına: nereden → nereye */
  items: { taskId: string; title: string; from: number[]; to: { start: string; end: string }[]; unplacedMin: number }[];
  /** Takvimden kaldırılacak, yanıtlanmamış bloklar */
  drops: string[];
  /** Yeni yerleştirilecek bloklar (onayda aynen uygulanır) */
  creates: PlacedBlock[];
  moved: number;
};

export function buildProposal(missed: MissedBlock[], placed: PlacedBlock[], unplaced: Unplaced[]): ReplanProposal {
  const ids = [...new Set(missed.map((m) => m.taskId))];
  const items = ids.map((taskId) => {
    const own = missed.filter((m) => m.taskId === taskId).sort((a, b) => a.startMs - b.startMs);
    return {
      taskId,
      title: own[0].title,
      from: own.map((m) => m.startMs),
      to: placed
        .filter((p) => p.taskId === taskId)
        .map((p) => ({ start: p.start, end: p.end }))
        .sort((a, b) => a.start.localeCompare(b.start)),
      unplacedMin: unplaced.find((u) => u.taskId === taskId)?.minutesLeft ?? 0,
    };
  });
  const wanted = new Set(ids);
  const creates = placed.filter((p) => wanted.has(p.taskId)).map((p) => ({ taskId: p.taskId, title: p.title, start: p.start, end: p.end, part: p.part, ...(p.reason ? { reason: p.reason } : {}) }));
  return { items, creates, drops: missed.filter((m) => !m.hasOutcome).map((m) => m.eventId), moved: missed.length };
}

const dayOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Küçük değişiklik: her şey aynı gün içinde, en fazla 2 saat kayıyor, en fazla 3 blok etkileniyor, sıra
 * korunuyor ve açıkta iş kalmıyor. Küçük olmayan her değişiklik onay ister (otomatik mod dışında).
 */
export function isSmallChange(p: Pick<ReplanProposal, "items" | "creates" | "drops">, unplaced: number, today: string): boolean {
  if (unplaced > 0 || !p.creates.length || p.creates.length > 3 || p.drops.length > 3) return false;
  const items = [...p.items].sort((a, b) => a.from[0] - b.from[0]);
  let prev = -Infinity;
  for (const i of items) {
    if (!i.to.length || i.from.some((f) => dayOf(f) !== today)) return false;
    for (const t of i.to) {
      const start = Date.parse(t.start);
      if (dayOf(start) !== today || Math.abs(start - i.from[0]) > 2 * 3_600_000) return false;
    }
    const first = Date.parse(i.to[0].start);
    if (first < prev) return false;
    prev = first;
  }
  return true;
}

export type FocusSpan = { taskId: string; startMs: number; endMs: number };
export type OpenBlock = { eventId: string; taskId: string; startMs: number; endMs: number };

/**
 * Bir odak oturumu kendi bloğunu en az 5 dakika aştıysa, üstüne bindiği ve henüz bitmemiş başka işlerin blokları.
 */
export function overrunBlocks(blocks: OpenBlock[], focus: FocusSpan[], now: number): string[] {
  const out = new Set<string>();
  for (const f of focus) {
    const own = blocks.filter((b) => b.taskId === f.taskId && b.startMs < f.endMs && b.endMs > f.startMs);
    if (!own.length) continue;
    const plannedEnd = Math.max(...own.map((b) => b.endMs));
    if (f.endMs - plannedEnd < 5 * 60_000) continue;
    for (const b of blocks) {
      if (b.taskId !== f.taskId && b.endMs > now && b.startMs < f.endMs && b.endMs > plannedEnd) out.add(b.eventId);
    }
  }
  return [...out];
}
