import { NextResponse } from "next/server";
import { runAs } from "@/lib/db";
import { sessionUserId } from "@/lib/http";
import { addInbox } from "@/lib/inbox";

export const dynamic = "force-dynamic";

/**
 * Paylaşım hedefi: telefonda Paylaş → Planlayıcı (WhatsApp mesajları metin olarak, tarayıcı paylaşımları bağlantı olarak gelir)
 * ve yer imi düğmesi. Başlık, metin ve bağlantı gelen kutusuna düşer; bağlantının başlığı ve tarihleri okunup öneri hazırlanır.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const userId = await sessionUserId(req);
  if (!userId) {
    const login = new URL("/giris", url);
    login.searchParams.set("next", url.pathname + url.search);
    return NextResponse.redirect(login);
  }
  const get = (k: string) => (url.searchParams.get(k) ?? "").trim();
  // Başka bir site kullanıcının gelen kutusuna kendiliğinden metin bırakamasın: paylaşım tarayıcıdan ya da uygulamanın kendisinden gelmeli.
  // Başka sitedeki yer imi düğmesi gibi çapraz site gezintileri ise kullanıcıya onaylatılır.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "none" && site !== "same-origin") {
    const ask = new URL("/paylas/onay", url);
    for (const k of ["title", "text", "url"]) if (get(k)) ask.searchParams.set(k, get(k).slice(0, 1500));
    return NextResponse.redirect(ask, 303);
  }
  const { title, text, url: link } = { title: get("title"), text: get("text"), url: get("url") };
  if (title || text || link) {
    try {
      await runAs(userId, () => addInbox({ title, text, url: link, source: "paylas" }));
    } catch {}
  }
  return NextResponse.redirect(new URL("/gelen-kutusu", url), 303);
}
