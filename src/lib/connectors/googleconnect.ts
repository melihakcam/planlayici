import { GOOGLE_SCOPES } from "./googleauth";
import { cleanLabel } from "./service";
import { saveConnection, syncConnection } from "./store";
import { getJson } from "./util";
import { appUrl, redirectUri } from "../google";
import { notifyConnectorImports } from "../push";

/** Google yetkilendirme kodunu Gmail/Drive bağlantısına çevirir (takvim bağlantısından ayrı saklanır). */
export async function connectGoogleService(service: "gmail" | "drive", code: string) {
  const tok = await getJson<{ access_token: string; expires_in: number; refresh_token?: string; scope?: string }>("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri(),
    }),
  });
  if (!tok.scope || !tok.scope.includes(GOOGLE_SCOPES[service])) throw new Error("izin-eksik");
  if (!tok.refresh_token) throw new Error("Google yenileme anahtarı vermedi");
  await saveConnection(
    service,
    { refresh_token: tok.refresh_token, access_token: tok.access_token, expires_at: String(Date.now() + tok.expires_in * 1000) },
    service === "gmail" ? { label: cleanLabel(undefined) } : {},
  );
  const r = await syncConnection(service);
  if (r.created.length) await notifyConnectorImports([{ service, created: r.created }]);
}

export const baglantilarUrl = (q: string) => `${appUrl()}/baglantilar?${q}`;
