/** Yeniden plan önerisi: kayan blokları ve yeni yerleşimi görev bazında tek öneride toplar (saf). */
export type MissedBlock = { eventId: string; taskId: string; title: string; startMs: number; endMs: number; hasOutcome: boolean };
export type PlacedBlock = { taskId: string; title: string; start: string; end: string; part?: string };
export type Unplaced = { taskId: string; title: string; minutesLeft: number };

export type ReplanProposal = {
  /** Görev başına: nereden → nereye */
  items: { taskId: string; title: string; from: number[]; to: { start: string; end: string }[]; unplacedMin: number }[];
  /** Takvimden kaldırılacak, yanıtlanmamış bloklar */
  drops: string[];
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
  return { items, drops: missed.filter((m) => !m.hasOutcome).map((m) => m.eventId), moved: missed.length };
}
