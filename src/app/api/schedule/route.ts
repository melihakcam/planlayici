import { syncNow } from "@/lib/events";
import { body, json, route } from "@/lib/http";
import { applyCatchUp, autoPlan, catchUpProposal, freeSlots, ProposalChanged, type CatchUpPayload } from "@/lib/scheduler";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Bugünkü boş zaman aralıkları */
export const GET = route(async () => json(await freeSlots(Date.now(), 1)));

/**
 * { replan?, taskIds?, days? } → akıllı planla
 * { catchUp: true } → kayan işler için yeniden plan ÖNERİSİ (hiçbir şey değişmez)
 * { catchUp: true, apply: true, drops, creates } → gösterilen öneriyi aynen uygula (yalnızca kullanıcı onayladığında);
 *   öneri arada geçersiz olduysa 409 ve güncel öneri
 */
export const POST = route(async (req) => {
  const b = await body<{ replan?: boolean; taskIds?: string[]; days?: number; catchUp?: boolean; apply?: boolean } & Partial<CatchUpPayload>>(req);
  // Planlamadan önce Google'daki son durumu al ki çakışma olmasın.
  await syncNow().catch(() => {});
  if (b.catchUp && b.apply) {
    if (!Array.isArray(b.drops) || !Array.isArray(b.creates)) return json({ error: "Öneri eksik; yeniden iste" }, 400);
    try {
      return json(await applyCatchUp({ drops: b.drops.map(String), creates: b.creates }, { skipHeld: true }));
    } catch (e) {
      if (e instanceof ProposalChanged) return json({ error: e.message, proposal: await catchUpProposal(0, true) }, 409);
      throw e;
    }
  }
  if (b.catchUp) return json(await catchUpProposal(0, true));
  return json(await autoPlan(b));
});
