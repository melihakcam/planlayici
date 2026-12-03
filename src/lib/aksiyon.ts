import { addDays, run, ymd } from "./db";
import { autoPlan, type PlanResult } from "./scheduler";
import { deleteTask, dropFutureBlocks, getTask } from "./tasks";

export type TaskAction = "ertele" | "yarina" | "kucult" | "yeniden" | "birak";
export const TASK_ACTIONS: TaskAction[] = ["ertele", "yarina", "kucult", "yeniden", "birak"];

const dayStart = (n: number) => {
  const d = addDays(new Date(), n);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/**
 * Taşan gün ve sık ertelenen işler için tek dokunuşlu eylemler. Hepsi kullanıcının kendi dokunuşuyla çalışır;
 * uygulama kendiliğinden takvimi değiştirmez.
 *  - ertele: bugünün bloklarını kaldırır, işi ileriki günlere (yarından sonra) yerleştirir; erteleme sayacı artar
 *  - yarina: işi yarının boş saatlerine taşır; erteleme sayacı artar
 *  - kucult: tahmini yarıya indirir ve yeniden yerleştirir
 *  - yeniden: sayacı sıfırlayıp en yakın boşluklara yeniden planlar
 *  - birak: işi tamamen siler
 */
export async function applyTaskAction(taskId: string, action: TaskAction): Promise<{ plan: PlanResult | null; message: string }> {
  const t = await getTask(taskId);
  if (!t) throw new Error("Görev bulunamadı");
  if (action === "birak") {
    await deleteTask(taskId);
    return { plan: null, message: "İş listeden kaldırıldı" };
  }
  await dropFutureBlocks(taskId);
  if (action === "ertele" || action === "yarina") {
    // Bugüne ve bu güne ait işaretler kalkar; sayaç artar.
    await run("DELETE FROM task_day WHERE user_id = @me AND task_id = ? AND kind IN ('planned', 'top')", [taskId]);
    await run("UPDATE tasks SET postponed = postponed + 1 WHERE id = ?", [taskId]);
    if (action === "yarina") {
      await run(
        `INSERT INTO task_day (user_id, task_id, date, kind) VALUES (@me, ?, ?, 'planned')
         ON CONFLICT (user_id, task_id, kind) DO UPDATE SET date = excluded.date`,
        [taskId, ymd(addDays(new Date(), 1))],
      );
      const plan = await autoPlan({ taskIds: [taskId], fromMs: dayStart(1), days: 1 });
      return { plan, message: plan.planned.length ? "Yarına taşındı" : "Yarın boş yer yok; iş ayrıldı ama yerleşemedi" };
    }
    const plan = await autoPlan({ taskIds: [taskId], fromMs: dayStart(2) });
    return { plan, message: "İleriki günlere ertelendi" };
  }
  if (action === "kucult") {
    const half = Math.max(5, Math.round(t.duration_min / 2 / 5) * 5);
    await run("UPDATE tasks SET duration_min = ? WHERE id = ?", [half, taskId]);
    const plan = await autoPlan({ taskIds: [taskId] });
    return { plan, message: `Tahmin ${half} dakikaya küçültüldü` };
  }
  await run("UPDATE tasks SET postponed = 0 WHERE id = ?", [taskId]);
  const plan = await autoPlan({ taskIds: [taskId] });
  return { plan, message: "Yeniden planlandı" };
}
