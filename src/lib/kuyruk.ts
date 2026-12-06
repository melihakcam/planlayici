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

/**
 * Takvimde tek bir öneri bloğunu kabul eder (gerekirse kullanıcının taşıdığı saatle). Yalnızca kuyruktaki,
 * kullanıcıya düşen bir iş için yazılır; geri alma kaydı tutulur.
 */
export async function applyOne(c: { taskId: string; start: string; end: string; part?: string; reason?: string }) {
  const s0 = Date.parse(c.start);
  const e0 = Date.parse(c.end);
  if (!Number.isFinite(s0) || !Number.isFinite(e0) || e0 - s0 < 5 * 60_000) throw new Error("Geçersiz saat");
  if (!(await queueIds()).includes(String(c.taskId))) throw new Error("Bu iş artık plana girmeyi beklemiyor; sayfayı yenile");
  let out: { count: number; undoId: string | undefined } = { count: 0, undoId: undefined };
  await tryLock(QUEUE_LOCK, async () => {
    // Aynı öneri iki kez kabul edilirse ikinci blok yazılmaz
    const var_ = await all("SELECT 1 FROM events WHERE user_id = @me AND deleted = 0 AND task_id = ? AND start_ms = ?", [String(c.taskId), s0]);
    if (var_.length) return;
    const s = await getSettings();
    const r = await placeBlocks([{ taskId: String(c.taskId), start: s0, end: e0, part: c.part, reason: c.reason }], s.reminderMin);
    const snap = emptySnapshot("kuyruk", "1 blok plana eklendi");
    snap.created = r.ids;
    out = { count: r.ids.length, undoId: r.ids.length ? await saveUndo(snap) : undefined };
  });
  return out;
}

/** Bugün ekranı: bekleyen yerleşim ve haftalık hedef açığı. */
export async function queueState() {
  const [proposal, goals] = await Promise.all([queueProposal(), distributeWeek({ dryRun: true })]);
  return { ...proposal, goals: goals.gap > 0 ? goals.gap : 0 };
}
