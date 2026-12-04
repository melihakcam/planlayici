import { connectorKeyReady } from "./crypto";
import { DEFAULT_LABEL } from "./gmail";
import { SERVICE_INFO, isService } from "./index";
import { parseDatabaseId } from "./notion";
import { listConnections } from "./store";
import type { ServiceId } from "./types";

/** Kullanıcıdan gelen yapıştırılmış anahtar ve ayarları doğrular; kimlik bilgisi ve ayar döner. */
export function validateInput(service: ServiceId, input: Record<string, unknown>): { creds: Record<string, string>; config: Record<string, string> } {
  const str = (k: string, max = 300) => (typeof input[k] === "string" ? (input[k] as string).trim().slice(0, max) : "");
  const token = str("token", 500);
  if (service === "notion") {
    const databaseId = parseDatabaseId(str("databaseId"));
    if (!/^(secret_|ntn_)[\w]{20,}$/.test(token)) throw new Error("Notion anahtarı “secret_” ya da “ntn_” ile başlamalı");
    if (!databaseId) throw new Error("Veritabanı kimliği ya da bağlantısı geçersiz");
    return { creds: { token }, config: { databaseId } };
  }
  if (service === "clickup") {
    if (!/^pk_[\w]{10,}$/.test(token)) throw new Error("ClickUp kişisel anahtarı “pk_” ile başlamalı");
    return { creds: { token }, config: {} };
  }
  if (service === "slack") {
    if (!/^xox[pe]-[\w-]{10,}$/.test(token)) throw new Error("Slack kullanıcı anahtarı “xoxp-” ile başlamalı");
    return { creds: { token }, config: {} };
  }
  throw new Error("Bu servis Google ile bağlanır");
}

export function cleanLabel(v: unknown) {
  const s = typeof v === "string" ? v.replace(/["\\\u0000-\u001f]/g, "").trim().slice(0, 50) : "";
  return s || DEFAULT_LABEL;
}

export async function overview() {
  const conns = new Map((await listConnections()).map((c) => [c.service, c]));
  return {
    keyReady: connectorKeyReady(),
    googleReady: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    services: (Object.keys(SERVICE_INFO) as ServiceId[]).map((id) => {
      const c = conns.get(id);
      return {
        id,
        ...SERVICE_INFO[id],
        connected: Boolean(c),
        lastSyncMs: c?.lastSyncMs ?? null,
        lastError: c?.lastError ?? null,
        config: c?.config ?? {},
      };
    }),
  };
}

export { isService };
