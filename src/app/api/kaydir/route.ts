import { body, json, route } from "@/lib/http";
import { getSettings } from "@/lib/settings";
import { applyShift, PlanChanged, shiftProposal } from "@/lib/yarin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Güne başla sonrası: bugünkü planın uyanma saatine göre kaydırılma önerisi (hiçbir şey değişmez). */
export const GET = route(async () => json(await shiftProposal()));

/** { onayla: true, moves: [{ id, toStart }] } → gösterilen kaydırmayı uygular. */
export const POST = route(async (req) => {
  const b = await body<{ onayla?: boolean; moves?: { id: string; toStart: number }[] }>(req);
  if (!b.onayla || !Array.isArray(b.moves)) return json({ error: "Onay gerekli" }, 400);
  const s = await getSettings();
  try {
    return json(await applyShift({ expected: b.moves.map((m) => ({ id: String(m.id), toStart: Number(m.toStart) })), undo: s.planMode === "otomatik" }));
  } catch (e) {
    if (e instanceof PlanChanged) return json({ error: e.message, proposal: await shiftProposal() }, 409);
    throw e;
  }
});
