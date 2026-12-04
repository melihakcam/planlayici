import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, readSession } from "@/lib/auth";

/**
 * İmzalı oturum çerezi olmayan istekler giriş sayfasına yönlendirilir; API'ler 401 döner.
 * Kullanıcının var olup olmadığı ve oturum sürümü burada değil, rota içinde (http.ts) sorgulanır (middleware veritabanına erişmez).
 */
export async function middleware(req: NextRequest) {
  if (await readSession(req.cookies.get(AUTH_COOKIE)?.value)) return NextResponse.next();

  // Sağlık denetimi kendi içinde CRON_SECRET'ı da kabul eder.
  if (req.nextUrl.pathname === "/api/health" && req.headers.get("authorization")?.startsWith("Bearer ")) {
    return NextResponse.next();
  }
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Giriş gerekli" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/giris";
  url.search = `?next=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Giriş sayfası, zamanlayıcı uçları ve statik dosyalar hariç her şey korunur.
  matcher: ["/((?!_next/static|_next/image|icon\.svg|favicon\.ico|manifest\.webmanifest|sw\.js|offline\.html|icons/|giris|gizlilik|api/giris|api/cron|api/tick|api/yakala$).*)"],
};
