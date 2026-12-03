import { NextResponse } from "next/server";
import { runAs } from "@/lib/db";
import { sessionUserId } from "@/lib/http";
import { addInbox } from "@/lib/inbox";

export const dynamic = "force-dynamic";

/** PWA paylaşım hedefi: telefonda Paylaş → Planlayıcı. Başlık, metin ve bağlantı gelen kutusuna düşer. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const userId = await sessionUserId(req);
  if (!userId) {
    const login = new URL("/giris", url);
    login.searchParams.set("next", url.pathname + url.search);
    return NextResponse.redirect(login);
  }
  // Başka bir site kullanıcının gelen kutusuna metin bırakamasın: paylaşım tarayıcıdan ya da uygulamanın kendisinden gelmeli.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "none" && site !== "same-origin") return NextResponse.redirect(new URL("/gelen-kutusu", url), 303);
  const parts = ["title", "text", "url"].map((k) => (url.searchParams.get(k) ?? "").trim()).filter(Boolean);
  // Bir parça başka birinin içindeyse (ör. bağlantı hem metinde hem url'de) tekrarlama.
  const unique = parts.filter((p, i) => !parts.some((q, j) => j !== i && q.includes(p) && (q !== p || j < i)));
  const text = unique.join(" — ");
  if (text) await runAs(userId, () => addInbox({ text, source: "paylas" }));
  return NextResponse.redirect(new URL("/gelen-kutusu", url), 303);
}
