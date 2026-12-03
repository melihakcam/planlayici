import { body, json, route, type IdCtx } from "@/lib/http";
import { processInbox } from "@/lib/inbox";

export const dynamic = "force-dynamic";

/** İşlendi olarak işaretle (göreve çevrildi ya da arşivlendi). */
export const POST = route<IdCtx>(async (req, ctx) => {
  await body(req);
  return json({ changes: await processInbox((await ctx.params).id) });
});
export const DELETE = route<IdCtx>(async (_req, ctx) => json({ changes: await processInbox((await ctx.params).id) }));
