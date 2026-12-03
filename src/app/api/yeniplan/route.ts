import { syncNow } from "@/lib/events";
import { body, json, route } from "@/lib/http";
import { applyCatchUp, catchUpProposal } from "@/lib/scheduler";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Kayan işler için yeniden plan önerisi. Hiçbir şeyi değiştirmez. */
export const GET = route(async () => {
  await syncNow().catch(() => {});
  return json(await catchUpProposal());
});

/** { onayla: true } → öneriyi uygular. Onay olmadan hiçbir şey yapılmaz. */
export const POST = route(async (req) => {
  const b = await body<{ onayla?: boolean }>(req);
  if (!b.onayla) return json({ error: "Onay gerekli" }, 400);
  await syncNow().catch(() => {});
  return json(await applyCatchUp());
});
