import { NextResponse, type NextRequest } from "next/server";
import { runAs } from "@/lib/db";
import { syncNow } from "@/lib/events";
import { appUrl, connectWithCode } from "@/lib/google";
import { sessionUserId } from "@/lib/http";
import { baglantilarUrl, connectGoogleService } from "@/lib/connectors/googleconnect";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const u = new URL(req.url);
  const service = req.cookies.get("g_oauth_service")?.value;
  if (service === "gmail" || service === "drive") return serviceCallback(req, u, service);
  const back = (q: string) => {
    const res = NextResponse.redirect(`${appUrl()}/ayarlar?google=${q}`);
    res.cookies.delete("g_oauth_state");
    return res;
  };
  if (u.searchParams.get("error")) return back("iptal");
  const code = u.searchParams.get("code");
  const state = u.searchParams.get("state");
  if (!code || !state || state !== req.cookies.get("g_oauth_state")?.value) return back("gecersiz");
  // Bağlantı, giriş yapmış kullanıcının hesabına yazılır.
  const userId = await sessionUserId(req);
  if (!userId) return back("gecersiz");
  return runAs(userId, async () => {
    try {
      await connectWithCode(code);
      await syncNow().catch((e) => console.error("[ilk senkron]", e));
      return back("baglandi");
    } catch (e) {
      console.error("[google callback]", e);
      return back((e as Error).message === "takvim-izni-yok" ? "izin-eksik" : "hata");
    }
  });
}

/** Gmail / Drive için kademeli izin dönüşü: sonuç Bağlantılar sayfasında gösterilir. */
async function serviceCallback(req: NextRequest, u: URL, service: "gmail" | "drive") {
  const back = (q: string) => {
    const res = NextResponse.redirect(baglantilarUrl(q));
    res.cookies.delete("g_oauth_state");
    res.cookies.delete("g_oauth_service");
    return res;
  };
  if (u.searchParams.get("error")) return back("hata=iptal");
  const code = u.searchParams.get("code");
  const state = u.searchParams.get("state");
  if (!code || !state || state !== req.cookies.get("g_oauth_state")?.value) return back("hata=gecersiz");
  const userId = await sessionUserId(req);
  if (!userId) return back("hata=gecersiz");
  return runAs(userId, async () => {
    try {
      await connectGoogleService(service, code);
      return back(`baglandi=${service}`);
    } catch (e) {
      console.error("[google servis callback]", (e as Error).message);
      return back((e as Error).message === "izin-eksik" ? "hata=izin-eksik" : "hata=genel");
    }
  });
}
