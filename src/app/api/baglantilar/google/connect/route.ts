import { NextResponse } from "next/server";
import { connectorKeyReady } from "@/lib/connectors/crypto";
import { GOOGLE_SCOPES } from "@/lib/connectors/googleauth";
import { appUrl, googleConfigured, redirectUri } from "@/lib/google";

export const dynamic = "force-dynamic";

/** Kademeli izin: yalnızca kullanıcı "bağla"ya basınca ilgili Google kapsamı istenir. */
export function GET(req: Request) {
  const service = new URL(req.url).searchParams.get("service");
  const back = (q: string) => NextResponse.redirect(`${appUrl()}/baglantilar?hata=${q}`);
  if (service !== "gmail" && service !== "drive") return back("servis");
  if (!googleConfigured()) return back("google-yok");
  if (!connectorKeyReady()) return back("anahtar-yok");
  const state = crypto.randomUUID();
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: `openid email ${GOOGLE_SCOPES[service]}`,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  const res = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  const opts = { httpOnly: true, sameSite: "lax" as const, path: "/", maxAge: 600 };
  res.cookies.set("g_oauth_state", state, opts);
  res.cookies.set("g_oauth_service", service, opts);
  return res;
}
