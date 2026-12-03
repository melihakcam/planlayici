import { addDays, me, parseYmd, run, ymd } from "./db";
import { dayBounds } from "./gun";
import { autoPlan, type PlanResult } from "./scheduler";
import { bumpPostponed, deleteTask, dropFutureBlocks, getTask, resetPostponed, setMyEstimate } from "./tasks";

export type TaskAction = "ertele" | "yarina" | "kucult" | "yeniden" | "birak";
export const TASK_ACTIONS: TaskAction[] = ["ertele", "yarina", "kucult", "yeniden", "birak"];

/** Öznel günün n gün sonrasının başlangıcı: gece yarısı, ya da açık gün hâlâ sürüyorsa onun bitişi. */
async function nextDayStart(n: number) {
  const b = await dayBounds(Date.now());
  const mid = addDays(new Date(b.startMs), n).getTime();
  return n === 1 ? Math.max(mid, b.endMs) : mid;
}

/**
 * Taşan gün ve sık ertelenen işler için tek dokunuşlu eylemler. Hepsi kullanıcının kendi dokunuşuyla çalışır;
 * uygulama kendiliğinden takvimi değiştirmez.
 *  - ertele: bugünün bloklarını kaldırır, işi ileriki günlere (yarından sonra) yerleştirir; erteleme sayacı artar
 *  - yarina: işi yarının boş saatlerine taşır; erteleme sayacı artar
 *  - kucult: tahmini yarıya indirir ve yeniden yerleştirir
 *  - yeniden: sayacı sıfırlayıp en yakın boşluklara yeniden planlar
 *  - birak: işi oluşturan kişi için tamamen siler; başkası (ortak görev) yalnızca kendi gününden kaldırır
 */
export async function applyTaskAction(taskId: string, action: TaskAction): Promise<{ plan: PlanResult | null; message: string }> {
  const t = await getTask(taskId);
  if (!t) throw new Error("Görev bulunamadı");
  if (action === "birak") {
    if (t.user_id !== me()) {
      // Ortak görev başkasının; yalnızca kendi planımdan çıkar, diğer kişi için görev yerinde kalır.
      await dropFutureBlocks(taskId);
      await run("DELETE FROM task_day WHERE user_id = @me AND task_id = ?", [taskId]);
      return { plan: null, message: "İş kendi gününden kaldırıldı (görev oluşturan kişide duruyor)" };
    }
    await deleteTask(taskId);
    return { plan: null, message: "İş listeden kaldırıldı" };
  }
  await dropFutureBlocks(taskId);
  if (action === "ertele" || action === "yarina") {
    // Bugüne ve bu güne ait işaretler kalkar; sayaç artar.
    await run("DELETE FROM task_day WHERE user_id = @me AND task_id = ? AND kind IN ('planned', 'top')", [taskId]);
    await bumpPostponed(taskId);
    if (action === "yarina") {
      const b = await dayBounds(Date.now());
      await run(
        `INSERT INTO task_day (user_id, task_id, date, kind) VALUES (@me, ?, ?, 'planned')
         ON CONFLICT (user_id, task_id, kind) DO UPDATE SET date = excluded.date`,
        [taskId, ymd(addDays(parseYmd(b.date), 1))],
      );
      const plan = await autoPlan({ taskIds: [taskId], fromMs: await nextDayStart(1), days: 1 });
      return { plan, message: plan.planned.length ? "Yarına taşındı" : "Yarın boş yer yok; iş ayrıldı ama yerleşemedi" };
    }
    const plan = await autoPlan({ taskIds: [taskId], fromMs: await nextDayStart(2) });
    return { plan, message: "İleriki günlere ertelendi" };
  }
  if (action === "kucult") {
    const half = Math.max(5, Math.round(t.duration_min / 2 / 5) * 5);
    await setMyEstimate(taskId, half);
    const plan = await autoPlan({ taskIds: [taskId] });
    return { plan, message: `Tahmin ${half} dakikaya küçültüldü` };
  }
  await resetPostponed(taskId);
  const plan = await autoPlan({ taskIds: [taskId] });
  return { plan, message: "Yeniden planlandı" };
}
