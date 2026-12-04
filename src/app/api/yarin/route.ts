import { syncNow } from "@/lib/events";
import { body, json, route } from "@/lib/http";
import { getSettings } from "@/lib/settings";
import { applyTomorrow, PlanChanged, previewTomorrow, type PlacementInput } from "@/lib/yarin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Yarının planı önerisi (motorla hesaplanır, hiçbir şey yazılmaz) ve planlama modu. */
export const GET = route(async () => {
  await syncNow().catch(() => {});
  const [plan, s] = await Promise.all([previewTomorrow(), getSettings()]);
  return json({ ...plan, mode: s.planMode });
});

/**
 * { onayla: true, creates } → gösterilen öneriyi aynen uygular. Otomatik modda geri alma görüntüsü saklanır ve
 * undoId döner. Öneri arada geçersiz olduysa hiçbir şey yazılmaz; 409 ile güncel öneri döner.
 */
export const POST = route(async (req) => {
  const b = await body<{ onayla?: boolean; creates?: PlacementInput[] }>(req);
  if (!b.onayla) return json({ error: "Onay gerekli" }, 400);
  if (!Array.isArray(b.creates)) return json({ error: "Öneri eksik; sayfayı yenileyip tekrar dene" }, 400);
  await syncNow().catch(() => {});
  const s = await getSettings();
  try {
    return json(await applyTomorrow(b.creates, { undo: s.planMode === "otomatik" }));
  } catch (e) {
    if (e instanceof PlanChanged) return json({ error: e.message, plan: { ...(await previewTomorrow()), mode: s.planMode } }, 409);
    throw e;
  }
});
