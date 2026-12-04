import { ConnectorError, type ConnectorCtx } from "./types.ts";
import { getJson } from "./util.ts";

export const GOOGLE_SCOPES = {
  gmail: "https://www.googleapis.com/auth/gmail.readonly",
  drive: "https://www.googleapis.com/auth/drive.metadata.readonly",
} as const;

const TOKEN_URL = "https://oauth2.googleapis.com/token";

/** Bağlantının kendi yenileme anahtarıyla erişim anahtarı alır (takvim bağlantısından bağımsız). */
export async function googleAccess(ctx: ConnectorCtx, f: typeof fetch = fetch): Promise<string> {
  const exp = Number(ctx.creds.expires_at || 0);
  if (ctx.creds.access_token && exp > Date.now() + 60_000) return ctx.creds.access_token;
  if (!ctx.creds.refresh_token) throw new ConnectorError("Google oturumu yok, yeniden bağlanın", 401);
  try {
    const tok = await getJson<{ access_token: string; expires_in: number }>(
      TOKEN_URL,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: process.env.GOOGLE_CLIENT_ID || "",
          client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
          refresh_token: ctx.creds.refresh_token,
          grant_type: "refresh_token",
        }),
      },
      f,
    );
    ctx.creds = { ...ctx.creds, access_token: tok.access_token, expires_at: String(Date.now() + tok.expires_in * 1000) };
    await ctx.saveCreds(ctx.creds);
    return tok.access_token;
  } catch (e) {
    if (e instanceof ConnectorError && (e.status === 400 || e.status === 401)) {
      throw new ConnectorError("Google oturumu sona erdi, yeniden bağlanın", 401);
    }
    throw e;
  }
}
