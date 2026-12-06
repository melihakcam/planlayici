import { NextResponse } from "next/server";
import { sessionUserId } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * Paylaşım hedefi: telefonda Paylaş → Planlayıcı ve yer imi düğmesi. Hiçbir şey kendiliğinden yazılmaz;
 * tek ekranda Takvime / Görev / Gelen'e at seçilir.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (!(await sessionUserId(req))) {
    const login = new URL("/giris", url);
    login.searchParams.set("next", url.pathname + url.search);
    return NextResponse.redirect(login);
  }
  const next = new URL("/paylas/onay", url);
  for (const k of ["title", "text", "url"]) {
    const v = (url.searchParams.get(k) ?? "").trim();
    if (v) next.searchParams.set(k, v.slice(0, 1500));
  }
  return NextResponse.redirect(next, 303);
}
