import { addDays, all, get, nowIso, parseYmd, run, ymd } from "./db";
import { emptySnapshot, type UndoSnapshot } from "./engine/undo";
import { ceilStep, MIN } from "./engine/window";
import { shiftToWake, type ShiftMove } from "./engine/shift";
import { formatMinutes } from "./engine/capacity";
import { suggestDay, YETISMEZ_SECENEK } from "./engine/place";
import { updateEvent } from "./events";
import { dayBounds, getDayState } from "./gun";
import { autoPlan, freeSlots, placeBlocks, type PlannedBlock } from "./scheduler";
import { getSettings } from "./settings";
import { saveUndo } from "./undo";
import { ASSIGNED_TO_ME, VISIBLE } from "./visibility";

/** Yarının planı: mevcut motorla (sıralama, kapasite, pencere, dersler, iş bloğu) kurulur. */

export class PlanChanged extends Error {
  constructor() {
    super("Plan sen bakarken değişti; öneri güncellendi. Yeni öneriye bir daha bak ve onayla.");
  }
}

export type TomorrowPlan = {
  date: string;
  /** Yarının planı için ayrılan zaman (ms): gece yarısı ya da açık günün bitişi */
  fromMs: number;
  planned: PlannedBlock[];
  unplanned: { taskId: string; title: string; minutesLeft: number }[];
  plannedMin: number;
  /** Yarın için zaten takvimde duran görev blokları */
  existing: { id: string; title: string; start: string; end: string }[];
  /** "Yarın planlandı" işareti */
  plannedAt: string | null;
};

/** Yarının tarihi ve planlamanın başlayabileceği an (öznel günün bitişinden sonra). */
export async function tomorrowBounds(now = Date.now()) {
  const b = await dayBounds(now);
  const date = ymd(addDays(parseYmd(b.date), 1));
  return { date, fromMs: Math.max(parseYmd(date).getTime(), b.endMs), toMs: addDays(parseYmd(date), 1).getTime() };
}

/** Yarının planı önerisi: hiçbir şeyi değiştirmez. */
export async function previewTomorrow(now = Date.now()): Promise<TomorrowPlan> {
  const t = await tomorrowBounds(now);
  const [res, existing, plan] = await Promise.all([
    autoPlan({ fromMs: t.fromMs, days: 1, dryRun: true, rankDate: t.date }),
    all<{ id: string; title: string; start: string; end: string }>(
      `SELECT id, title, start, "end" FROM events WHERE user_id = @me AND deleted = 0 AND task_id IS NOT NULL AND start_ms >= ? AND start_ms < ? ORDER BY start_ms`,
      [t.fromMs, t.toMs],
    ),
    get<{ planned_at: string | null }>("SELECT planned_at FROM daily_plans WHERE user_id = @me AND date = ?", [t.date]),
  ]);
  res.planned.sort((a, b) => a.start.localeCompare(b.start));
  const plannedMin = res.planned.reduce((a, p) => a + Math.round((Date.parse(p.end) - Date.parse(p.start)) / MIN), 0);
  return { date: t.date, fromMs: t.fromMs, planned: res.planned, unplanned: res.unplanned, plannedMin, existing, plannedAt: plan?.planned_at ?? null };
}

export type PlacementInput = { taskId: string; start: string; end: string; part?: string; reason?: string };

/**
 * Önerilen yerleşimi aynen uygular. Öneri arada geçersiz olduysa (plan, takvim ya da zaman değişti) hiçbir şey
 * yazılmaz ve PlanChanged fırlatılır. `undo` doluysa (otomatik mod) geri alma görüntüsü saklanır.
 */
export async function applyTomorrow(input: PlacementInput[], opts: { undo?: boolean; now?: number } = {}) {
  const now = opts.now ?? Date.now();
  const t = await tomorrowBounds(now);
  const s = await getSettings();
  const creates = input.map((c) => ({ taskId: String(c.taskId), start: Date.parse(c.start), end: Date.parse(c.end), part: c.part, reason: c.reason })).sort((a, b) => a.start - b.start);
  for (let i = 0; i < creates.length; i++) {
    const c = creates[i];
    if (!Number.isFinite(c.start) || !Number.isFinite(c.end) || c.end - c.start < 5 * MIN) throw new PlanChanged();
    if (c.start < t.fromMs || c.end > t.toMs + 6 * 3_600_000) throw new PlanChanged();
    if (i > 0 && c.start < creates[i - 1].end) throw new PlanChanged();
  }
  if (creates.length) {
    const slots = await freeSlots(t.fromMs, 1);
    for (const c of creates) if (!slots.some((x) => x.start <= c.start && c.end <= x.end)) throw new PlanChanged();
    const ids = [...new Set(creates.map((c) => c.taskId))];
    const ok = await all<{ id: string }>(
      `SELECT t.id FROM tasks t WHERE t.status = 'todo' AND ${VISIBLE} AND ${ASSIGNED_TO_ME} AND t.id IN (${ids.map(() => "?").join(",")})`,
      ids,
    );
    if (ok.length !== ids.length) throw new PlanChanged();
  }

  const snap = emptySnapshot("yarin", "Yarının planı hazır");
  const { ids, planned } = await placeBlocks(creates, s.reminderMin);
  snap.created = ids;

  // Yarın için gün işaretleri: bloğu olan her iş "yarına ayrıldı"; en önemli 3 iş, kullanıcı kendisi seçmediyse işaretlenir.
  const order = [...new Set(creates.map((c) => c.taskId))];
  const topTaken = await get("SELECT 1 FROM task_day WHERE user_id = @me AND kind = 'top' AND date = ?", [t.date]);
  const topIds = topTaken ? [] : order.slice(0, 3);
  for (const [kind, list] of [["planned", order], ["top", topIds]] as const) {
    for (const taskId of list) {
      const prev = await get<{ date: string }>("SELECT date FROM task_day WHERE user_id = @me AND task_id = ? AND kind = ?", [taskId, kind]);
      // Bugüne ya da öncesine ayrılmış (devreden) iş başka bir güne çekilmesin
      if (kind === "planned" && prev && prev.date <= ymd(addDays(parseYmd(t.date), -1))) continue;
      snap.days.push({ taskId, kind, prev: prev?.date ?? null });
      await run(
        `INSERT INTO task_day (user_id, task_id, date, kind) SELECT @me, t.id, ?, ? FROM tasks t WHERE t.id = ? AND ${VISIBLE}
         ON CONFLICT (user_id, task_id, kind) DO UPDATE SET date = excluded.date`,
        [t.date, kind, taskId],
      );
    }
  }
  const prevPlan = await get<{ planned_at: string | null }>("SELECT planned_at FROM daily_plans WHERE user_id = @me AND date = ?", [t.date]);
  snap.dailyPlan = { date: t.date, prevPlannedAt: prevPlan?.planned_at ?? null };
  await run(
    `INSERT INTO daily_plans (user_id, date, planned_at) VALUES (@me, ?, ?)
     ON CONFLICT (user_id, date) DO UPDATE SET planned_at = EXCLUDED.planned_at`,
    [t.date, nowIso()],
  );
  const undoId = opts.undo && planned.length ? await saveUndo(snap) : undefined;
  return { planned, date: t.date, undoId };
}

/**
 * Otomatik mod: yarının planını kurar ve yazar. Yerleşecek iş yoksa null (yarının planı yine de "hazır" sayılmaz;
 * bu durumda kullanıcıya normal "Yarını planlayalım" bildirimi gider).
 */
export async function autoTomorrow(now = Date.now()) {
  const p = await previewTomorrow(now);
  if (p.plannedAt) return null;
  if (!p.planned.length) {
    // Yarın için zaten takvimde iş blokları varsa plan hazır sayılır
    if (p.existing.length)
      await run(
        `INSERT INTO daily_plans (user_id, date, planned_at) VALUES (@me, ?, ?)
         ON CONFLICT (user_id, date) DO UPDATE SET planned_at = EXCLUDED.planned_at`,
        [p.date, nowIso()],
      );
    return null;
  }
  try {
    const r = await applyTomorrow(p.planned.map((b) => ({ taskId: b.taskId, start: b.start, end: b.end, part: b.part, reason: b.reason })), { undo: true, now });
    return { ...r, count: new Set(r.planned.map((b) => b.taskId)).size };
  } catch (e) {
    if (e instanceof PlanChanged) return null;
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Güne başla'dan sonra: planlanan blokları gerçek uyanma saatine kaydır
// ---------------------------------------------------------------------------

export type ShiftProposal = {
  moves: (ShiftMove & { title: string })[];
  /** Bugüne sığmayan bloklar: nedeni ve önerilen gün */
  unfit: { id: string; title: string; reason: string; suggestedDate?: string }[];
};

/** Bugünün (öznel gün) yanıtlanmamış, planlayıcının yerleştirdiği görev blokları. */
async function todaysAutoBlocks(startMs: number, endMs: number) {
  return all<{ id: string; title: string; start_ms: number; end_ms: number; due: string | null }>(
    `SELECT e.id, e.title, e.start_ms, e.end_ms, t.due FROM events e JOIN tasks t ON t.id = e.task_id
     WHERE e.user_id = @me AND e.deleted = 0 AND e.auto_plan = 1 AND t.status = 'todo' AND e.start_ms >= ? AND e.start_ms < ?
       AND NOT EXISTS (SELECT 1 FROM block_outcomes o WHERE o.event_id = e.id AND o.user_id = @me)
     ORDER BY e.start_ms`,
    [startMs, endMs],
  );
}

/** Bugünkü planın uyanma saatine göre kaydırılması önerisi; hiçbir şeyi değiştirmez. */
export async function shiftProposal(now = Date.now()): Promise<ShiftProposal> {
  const state = await getDayState(now);
  if (!state) return { moves: [], unfit: [] };
  const b = await dayBounds(now);
  const blocks = await todaysAutoBlocks(b.startMs, b.endMs);
  if (!blocks.length) return { moves: [], unfit: [] };
  const s = await getSettings();
  const anchor = ceilStep(Math.max(state.startMs, now));
  const buffer = s.bufferMin * MIN;
  // Blokların kendi yerleri dolu sayılmaz; sabit iskelet, diğer etkinlikler ve uyku penceresi dolu kalır.
  const ids = blocks.map((x) => x.id);
  const free = await freeSlots(anchor, 1, ids);
  const r = shiftToWake({ blocks: blocks.map((x) => ({ id: x.id, startMs: Number(x.start_ms), endMs: Number(x.end_ms) })), free, anchorMs: anchor, bufferMs: buffer });
  const title = new Map(blocks.map((x) => [x.id, x.title]));
  const later = r.unfit.length ? await freeSlots(anchor, 8, ids) : [];
  const unfit = r.unfit.map((id) => {
    const x = blocks.find((v) => v.id === id)!;
    const len = Number(x.end_ms) - Number(x.start_ms);
    const eksik = formatMinutes(Math.round(len / MIN));
    const day = suggestDay(later, len, addDays(parseYmd(b.date), 1).getTime());
    // Son tarihten sonraki gün önerilmez
    if (x.due && (!day || day > x.due)) return { id, title: x.title, reason: `son tarihe yetişmez: ${eksik} eksik · ${YETISMEZ_SECENEK}` };
    return { id, title: x.title, reason: `bugün ${eksik} eksik zaman`, suggestedDate: day };
  });
  return { moves: r.moves.map((m) => ({ ...m, title: title.get(m.id) ?? "" })), unfit };
}

/**
 * Kaydırmayı uygular. `expected` verilirse (onaylanan öneri) güncel öneriyle aynı olmalı; değilse PlanChanged.
 */
export async function applyShift(opts: { expected?: { id: string; toStart: number }[]; undo?: boolean; now?: number } = {}) {
  const now = opts.now ?? Date.now();
  const p = await shiftProposal(now);
  if (opts.expected) {
    const a = [...opts.expected].sort((x, y) => x.id.localeCompare(y.id));
    const b = [...p.moves].sort((x, y) => x.id.localeCompare(y.id));
    if (a.length !== b.length || a.some((m, i) => m.id !== b[i].id || Number(m.toStart) !== b[i].toStart)) throw new PlanChanged();
  }
  if (!p.moves.length) return { moved: 0 as number, undoId: undefined as string | undefined, label: "" };
  const snap: UndoSnapshot = emptySnapshot("kaydir", "Plan uyanma saatine göre kaydırıldı");
  for (const m of p.moves) {
    await updateEvent(m.id, { start: new Date(m.toStart).toISOString(), end: new Date(m.toEnd).toISOString() });
    snap.moved.push({ id: m.id, fromStartMs: m.fromStart, fromEndMs: m.fromEnd, toStartMs: m.toStart, toEndMs: m.toEnd });
  }
  const undoId = opts.undo ? await saveUndo(snap) : undefined;
  return { moved: p.moves.length, undoId, label: snap.label };
}
