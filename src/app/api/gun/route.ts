import { endDay, getDayState, startDay } from "@/lib/gun";
import { body, json, route } from "@/lib/http";
import { getInsight, visibleMultiplier } from "@/lib/insight";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Geçerli gün kaydı ("Güne başla"), uyanıklık süresi ve geçmişten öğrenilen tahmin çarpanı. */
export const GET = route(async () => {
  const [state, s, insight] = await Promise.all([getDayState(Date.now()), getSettings(), getInsight()]);
  return json({ state, wakeHours: s.wakeHours, calibration: visibleMultiplier(insight) });
});

/**
 * { action: "start", at?, endAt? } → güne başla (planlama pencereleri bu andan başlar)
 * { action: "end", at? } → günü bitir / planlanan bitişi ayarla
 */
export const POST = route(async (req) => {
  const b = await body<{ action?: string; at?: number; endAt?: number | null }>(req);
  const now = Date.now();
  if (b.action === "start") return json({ state: await startDay(now, { at: b.at, endAt: b.endAt }) });
  if (b.action === "end") return json({ state: await endDay(now, b.at) });
  return json({ error: "Geçersiz işlem" }, 400);
});
