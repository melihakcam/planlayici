/**
 * Plana girmeyi bekleyen işler: bağlantılardan ve gelen kutusundan gelenler ile son tarihi olan her görev.
 * Öneri modunda yerleşim gösterilir; otomatik modda kendiliğinden yazılır ve geri alınabilir.
 */
import { all, tryLock } from "./db";
import { emptySnapshot } from "./engine/undo";
import { autoPlan, placeBlocks, type PlanResult } from "./scheduler";
import { distributeWeek } from "./sessions";
import { getSettings } from "./settings";
import { saveUndo } from "./undo";
import { ASSIGNED_TO_ME, VISIBLE } from "./visibility";

async function queueIds() {
  const rows = await all<{ id: string }>(
    `SELECT t.id FROM tasks t WHERE t.status = 'todo' AND t.auto_queue >= 0
       AND (t.auto_queue = 1 OR t.due IS NOT NULL) AND ${VISIBLE} AND ${ASSIGNED_TO_ME}
       AND NOT EXISTS (SELECT 1 FROM tasks c WHERE c.parent_id = t.id AND c.status = 'todo')`,
  );
  return rows.map((r) => r.id);
}

export async function queueProposal(): Promise<PlanResult> {
  const taskIds = await queueIds();
  // Boş liste autoPlan'de "hepsi" demek olurdu.
  return taskIds.length ? autoPlan({ taskIds, dryRun: true }) : { planned: [], unplanned: [] };
}

/** Düğme ile zamanlayıcı aynı anda çalışıp blokları iki kez yazmasın. */
const QUEUE_LOCK = 727276;

export async function applyQueue() {
  let out: Awaited<ReturnType<typeof apply>> = { count: 0, undoId: undefined, unplanned: [] };
  await tryLock(QUEUE_LOCK, async () => {
    out = await apply();
  });
  return out;
}

async function apply(): Promise<{ count: number; undoId: string | undefined; unplanned: PlanResult["unplanned"] }> {
  const p = await queueProposal();
  if (!p.planned.length) return { count: 0, undoId: undefined, unplanned: p.unplanned };
  const s = await getSettings();
  const r = await placeBlocks(
    p.planned.map((x) => ({ taskId: x.taskId, start: Date.parse(x.start), end: Date.parse(x.end), part: x.part, reason: x.reason })),
    s.reminderMin,
  );
  const snap = emptySnapshot("kuyruk", `${r.ids.length} blok plana eklendi`);
  snap.created = r.ids;
  return { count: r.ids.length, undoId: r.ids.length ? await saveUndo(snap) : undefined, unplanned: p.unplanned };
}

/** Bugün ekranı: bekleyen yerleşim ve haftalık hedef açığı. */
export async function queueState() {
  const [proposal, goals] = await Promise.all([queueProposal(), distributeWeek({ dryRun: true })]);
  return { ...proposal, goals: goals.gap > 0 ? goals.gap : 0 };
}
