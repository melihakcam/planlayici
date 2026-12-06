import { body, json, route } from "@/lib/http";
import { applyQueue, queueState } from "@/lib/kuyruk";
import { distributeWeek } from "@/lib/sessions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Plana girmeyi bekleyenler; hiçbir şey değişmez (otomatik modda yerleşimi zamanlayıcı yazar). */
export const GET = route(async () => json(await queueState()));

/** { hedef: true } → haftalık hedef açığını günlere dağıt; yoksa bekleyen işleri yerleştir. */
export const POST = route(async (req) => {
  const b = await body<{ hedef?: boolean }>(req);
  if (b.hedef) return json(await distributeWeek());
  return json(await applyQueue());
});
