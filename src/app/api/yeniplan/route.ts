import { syncNow } from "@/lib/events";
import { body, json, route } from "@/lib/http";
import { applyCatchUp, catchUpProposal, ProposalChanged, type CatchUpPayload } from "@/lib/scheduler";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Kayan işler için yeniden plan önerisi (silinecek ve eklenecek bloklarıyla). Hiçbir şeyi değiştirmez.
 * "Bunu taşıma" denen ya da geri alınıp yerine konan bloklar öneriye girmez; "Planı güncelle" de onlara dokunmaz.
 */
export const GET = route(async () => {
  await syncNow().catch(() => {});
  return json(await catchUpProposal(0, true));
});

/**
 * { onayla: true, drops, creates } → gösterilen öneriyi aynen uygular. Öneri arada geçersiz olduysa hiçbir şey
 * yazılmaz; 409 ile güncel öneri döner.
 */
export const POST = route(async (req) => {
  const b = await body<Partial<CatchUpPayload> & { onayla?: boolean }>(req);
  if (!b.onayla) return json({ error: "Onay gerekli" }, 400);
  if (!Array.isArray(b.drops) || !Array.isArray(b.creates)) return json({ error: "Öneri eksik; sayfayı yenileyip tekrar dene" }, 400);
  await syncNow().catch(() => {});
  try {
    return json(await applyCatchUp({ drops: b.drops.map(String), creates: b.creates }, { skipHeld: true }));
  } catch (e) {
    if (e instanceof ProposalChanged) return json({ error: e.message, proposal: await catchUpProposal(0, true) }, 409);
    throw e;
  }
});
