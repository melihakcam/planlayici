import { applyTaskAction, TASK_ACTIONS, type TaskAction } from "@/lib/aksiyon";
import { body, json, route } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** { taskId, action: "ertele" | "yarina" | "kucult" | "yeniden" | "birak" } → tek dokunuşlu düzeltme. */
export const POST = route(async (req) => {
  const b = await body<{ taskId?: string; action?: TaskAction }>(req);
  if (!b.taskId || !b.action || !TASK_ACTIONS.includes(b.action)) return json({ error: "Geçersiz istek" }, 400);
  return json(await applyTaskAction(b.taskId, b.action));
});
