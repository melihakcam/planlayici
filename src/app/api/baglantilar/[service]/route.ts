import { connectorKeyReady } from "@/lib/connectors/crypto";
import { cleanLabel, isService, validateInput } from "@/lib/connectors/service";
import { removeConnection, saveConnection, syncConnection, updateConfig } from "@/lib/connectors/store";
import { body, json, route } from "@/lib/http";
import { get } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Ctx = { params: Promise<{ service: string }> };

/** Token ile bağlanan servisler (Notion, ClickUp, Slack) ve Gmail etiket adı ayarı. */
export const POST = route<Ctx>(async (req, ctx) => {
  const { service } = await ctx.params;
  if (!isService(service)) return json({ error: "Bilinmeyen servis" }, 404);
  const input = await body(req);
  if (service === "gmail") {
    const had = await get("SELECT 1 FROM connections WHERE user_id = @me AND service = 'gmail'");
    if (!had) return json({ error: "Önce Gmail'i bağla" }, 400);
    await updateConfig("gmail", { label: cleanLabel(input.label) });
    return json({ ok: true });
  }
  if (service === "drive") return json({ error: "Drive Google ile bağlanır" }, 400);
  if (!connectorKeyReady()) return json({ error: "Sunucuda CONNECTOR_KEY tanımlı değil" }, 503);
  const { creds, config } = validateInput(service, input);
  await saveConnection(service, creds, config);
  const r = await syncConnection(service);
  if (r.error) {
    // Anahtar ya da ayar yanlışsa bağlantı kaydı tutulmaz.
    await removeConnection(service);
    return json({ error: r.error }, 400);
  }
  return json({ ok: true, imported: r.imported });
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const { service } = await ctx.params;
  if (!isService(service)) return json({ error: "Bilinmeyen servis" }, 404);
  await removeConnection(service);
  return json({ ok: true });
});
