import { body, json, route } from "@/lib/http";
import { applyOne, applyQueue, queueState } from "@/lib/kuyruk";
import { distributeWeek } from "@/lib/sessions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Plana girmeyi bekleyenler; hiçbir şey değişmez (otomatik modda yerleşimi zamanlayıcı yazar). */
export const GET = route(async () => json(await queueState()));

/**
 * { hedef: true } → haftalık hedef açığını günlere dağıt; { tek } → takvimdeki tek öneriyi kabul et;
 * yoksa bekleyen işleri yerleştir.
 */
export const POST = route(async (req) => {
  const b = await body<{ hedef?: boolean; tek?: { taskId: string; start: string; end: string; part?: string; reason?: string } }>(req);
  if (b.hedef) return json(await distributeWeek());
  if (b.tek) return json(await applyOne(b.tek));
  return json(await applyQueue());
});
