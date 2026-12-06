import { all, get, nowIso, run, uid } from "./db";
import { measuredActual, rawRemaining } from "./engine/calibration";
import { oturumMu } from "./engine/oturum";
import { getInsight } from "./insight";
import { bumpPostponed, getTask, setMyEstimate, updateTask } from "./tasks";

export type Outcome = "done" | "partial" | "skipped";
export const OUTCOMES: Outcome[] = ["done", "partial", "skipped"];

export type OutcomeRow = { event_id: string; task_id: string | null; outcome: Outcome; actual_min: number; planned_min: number };

const M = 60_000;

/** Verilen aralıktaki blok sonuçları (Bugün ekranı bunlarla "bitti/yarım/yapmadım" durumunu gösterir). */
export function listOutcomes(fromMs: number, toMs: number) {
  return all<OutcomeRow>(
    "SELECT event_id, task_id, outcome, actual_min, planned_min FROM block_outcomes WHERE user_id = @me AND start_ms >= ? AND start_ms < ?",
    [fromMs, toMs],
  );
}

/**
 * Bir görev bloğunun sonucunu kaydeder.
 *  - Bitti: gerçek süre = bloğa denk gelen odak oturumları; odak verisi yoksa 0 yazılır ve kayıt kalibrasyona
 *    girmez (blok süresi zaten tahmin x çarpandır, onu gerçek süre saymak çarpanı kendine bağlar). Görevin
 *    kalan tahmini bu bloğun payı kadar düşer; kalmadıysa görev tamamlanır.
 *  - Yarım: kalan dakika (varsayılan bloğun yarısı) takvim dakikasıdır; ham tahmin birimine (çarpana bölünerek)
 *    çevrilip göreve geri eklenir.
 *  - Yapmadım: görev ertelenmiş sayılır (kullanıcının kendi sayacı + 1).
 * Tahmin ve erteleme sayacı ortak görevlerde kişiye özeldir.
 * Aynı blok için ikinci yanıt yok sayılır (sonuçlar iki kez uygulanmasın).
 */
export async function recordOutcome(eventId: string, outcome: Outcome, remainingMin?: number) {
  if (!OUTCOMES.includes(outcome)) throw new Error("Geçersiz sonuç");
  const ev = await get<{ id: string; task_id: string | null; series_id: string | null; start_ms: number; end_ms: number }>(
    "SELECT id, task_id, series_id, start_ms, end_ms FROM events WHERE id = ? AND user_id = @me AND deleted = 0",
    [eventId],
  );
  if (ev && !ev.task_id && oturumMu(ev.series_id)) return recordSession(ev, outcome, remainingMin);
  if (!ev?.task_id) throw new Error("Görev bloğu bulunamadı");
  const task = await getTask(ev.task_id);
  if (!task) throw new Error("Görev bulunamadı");
  if (await get("SELECT 1 FROM block_outcomes WHERE user_id = @me AND event_id = ?", [eventId])) return { already: true as const };

  const start = Number(ev.start_ms);
  const end = Number(ev.end_ms);
  const blockMin = Math.max(5, Math.round((end - start) / M));
  const futureMin = Number(
    (
      await get<{ n: number }>(
        "SELECT (COALESCE(SUM(end_ms - start_ms), 0) / 60000)::int AS n FROM events WHERE task_id = ? AND user_id = @me AND deleted = 0 AND id <> ? AND end_ms > ?",
        [task.id, eventId, Date.now()],
      )
    )?.n ?? 0,
  );
  const share = blockMin / (blockMin + futureMin);
  const estimateShare = Math.round(task.duration_min * share);
  const futureEstimate = task.duration_min - estimateShare;
  const focusMin = Number(
    (
      await get<{ n: number }>(
        `SELECT COALESCE(SUM(minutes), 0)::int AS n FROM focus_sessions
         WHERE user_id = @me AND task_id = ? AND abandoned = 0 AND started_at >= ? AND started_at <= ?`,
        [task.id, new Date(start - 30 * M).toISOString(), new Date(end + 60 * M).toISOString()],
      )
    )?.n ?? 0,
  );

  const rest = Math.min(blockMin, Math.max(5, Math.round(Number(remainingMin) || blockMin / 2)));
  const actual = measuredActual(outcome, focusMin);

  await run(
    `INSERT INTO block_outcomes (id, user_id, event_id, task_id, planned_min, actual_min, estimate_min, outcome, energy, start_ms, created_at)
     VALUES (?, @me, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, event_id) DO NOTHING`,
    [uid(), eventId, task.id, blockMin, actual, estimateShare, outcome, task.energy, start, nowIso()],
  );

  if (outcome === "done") {
    if (task.duration_min - estimateShare < 5) await updateTask(task.id, { status: "done" });
    else await setMyEstimate(task.id, task.duration_min - estimateShare);
  } else if (outcome === "partial") {
    const area = (await get<{ area: string | null }>("SELECT p.area FROM projects p WHERE p.id = ?", [task.project_id ?? ""]))?.area;
    const mult = (await getInsight()).multiplierFor(area ?? "genel");
    await setMyEstimate(task.id, rawRemaining(rest, mult) + futureEstimate);
  } else {
    await bumpPostponed(task.id);
  }
  return { already: false as const, outcome, actual, taskDone: outcome === "done" && task.duration_min - estimateShare < 5 };
}

/**
 * Hedef oturumunun sonucu. Görevi yoktur: yapılan dakika actual_min'e yazılır; estimate_min 0 kaldığı için
 * kayıt tahmin kalibrasyonuna girmez.
 */
async function recordSession(ev: { id: string; start_ms: number; end_ms: number }, outcome: Outcome, remainingMin?: number) {
  const start = Number(ev.start_ms);
  const blockMin = Math.max(5, Math.round((Number(ev.end_ms) - start) / M));
  const rest = Math.min(blockMin, Math.max(5, Math.round(Number(remainingMin) || blockMin / 2)));
  const actual = outcome === "done" ? blockMin : outcome === "partial" ? blockMin - rest : 0;
  const r = await run(
    `INSERT INTO block_outcomes (id, user_id, event_id, task_id, planned_min, actual_min, estimate_min, outcome, energy, start_ms, created_at)
     VALUES (?, @me, ?, NULL, ?, ?, 0, ?, NULL, ?, ?) ON CONFLICT (user_id, event_id) DO NOTHING`,
    [uid(), ev.id, blockMin, actual, outcome, start, nowIso()],
  );
  if (!r.changes) return { already: true as const };
  return { already: false as const, outcome, actual, taskDone: false };
}
