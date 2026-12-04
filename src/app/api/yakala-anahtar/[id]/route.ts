import { json, route, type IdCtx } from "@/lib/http";
import { revokeToken } from "@/lib/tokens";

export const dynamic = "force-dynamic";

export const DELETE = route<IdCtx>(async (_req, ctx) => json({ changes: await revokeToken((await ctx.params).id) }));
