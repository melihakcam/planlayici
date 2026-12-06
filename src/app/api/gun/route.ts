import { endDay, getDayState, startDay, subjectiveDate } from "@/lib/gun";
import { body, json, route } from "@/lib/http";
import { setEnergy, energyBetween } from "@/lib/enerji";
import { getInsight, visibleMultiplier } from "@/lib/insight";
import { getSettings } from "@/lib/settings";
import { applyShift } from "@/lib/yarin";

export const dynamic = "force-dynamic";

/** Geçerli gün kaydı ("Güne başla"), uyanıklık süresi ve geçmişten öğrenilen tahmin çarpanı. */
export const GET = route(async () => {
  const [state, s, insight] = await Promise.all([getDayState(Date.now()), getSettings(), getInsight()]);
  const now = Date.now();
  const date = await subjectiveDate(now);
  return json({ state, wakeHours: s.wakeHours, calibration: visibleMultiplier(insight), energy: (await energyBetween(now, now)).get(date) ?? null });
});

/**
 * { action: "start", at?, endAt? } → güne başla (planlama pencereleri bu andan başlar)
 * { action: "end", at? } → günü bitir / planlanan bitişi ayarla
 */
export const POST = route(async (req) => {
  const b = await body<{ action?: string; at?: number; endAt?: number | null; level?: string }>(req);
  const now = Date.now();
  if (b.action === "start") {
    const state = await startDay(now, { at: b.at, endAt: b.endAt });
    // Otomatik modda, akşam kurulan plan gerçek uyanma saatine göre kendiliğinden kaydırılır (geri alınabilir).
    // Öner modunda öneri Bugün ekranında gösterilir (/api/kaydir). Kaydırma başarısız olsa da gün başlar.
    let shift: { moved: number; undoId?: string; label: string } | null = null;
    if ((await getSettings()).planMode === "otomatik") {
      shift = await applyShift({ undo: true, now }).catch((e) => (console.error("[kaydır]", e), null));
    }
    return json({ state, shift });
  }
  if (b.action === "energy") return json({ energy: await setEnergy(await subjectiveDate(now), b.level) });
  if (b.action === "end") return json({ state: await endDay(now, b.at) });
  return json({ error: "Geçersiz işlem" }, 400);
});
