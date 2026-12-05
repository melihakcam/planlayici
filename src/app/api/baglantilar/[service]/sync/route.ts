import { isService } from "@/lib/connectors/service";
import { syncConnection } from "@/lib/connectors/store";
import { all } from "@/lib/db";
import { json, route } from "@/lib/http";
import { notifyConnectorImports } from "@/lib/push";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Ctx = { params: Promise<{ service: string }> };

/** "Şimdi eşitle": son denemeden en az 1 dakika geçmiş olmalı. */
export const POST = route<Ctx>(async (_req, ctx) => {
  const { service } = await ctx.params;
  if (!isService(service)) return json({ error: "Bilinmeyen servis" }, 404);
  const [row] = await all<{ last_attempt_ms: number | null }>("SELECT last_attempt_ms FROM connections WHERE user_id = @me AND service = ?", [service]);
  if (!row) return json({ error: "Bağlantı yok" }, 404);
  if (row.last_attempt_ms && Date.now() - Number(row.last_attempt_ms) < 60_000) return json({ error: "Biraz önce eşitlendi, bir dakika sonra dene" }, 429);
  const r = await syncConnection(service);
  if (r.created.length) await notifyConnectorImports([{ service, created: r.created }]);
  return json(r);
});
