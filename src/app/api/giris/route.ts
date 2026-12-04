import { NextResponse } from "next/server";
import { AUTH_COOKIE, makeSession, safeEqual, sessionSecret } from "@/lib/auth";
import { trustedIp } from "@/lib/tokenutil";
import { body, json, sessionUserId, setSessionCookie } from "@/lib/http";
import {
  bumpSessionVersion,
  clearAttempts,
  countAttempt,
  createUser,
  LockedError,
  sessionVersion,
  userCount,
  verifyLogin,
  type User,
} from "@/lib/users";

export const dynamic = "force-dynamic";

const NO_SECRET = "Sunucuda SESSION_SECRET tanımlı değil; güvenlik için giriş kapalı. Ortam değişkenlerine uzun rastgele bir SESSION_SECRET ekle.";

async function startSession(user: User) {
  const token = await makeSession(user.id, await sessionVersion(user.id));
  if (!token) return json({ error: NO_SECRET }, 500);
  const res = NextResponse.json({ ok: true, user });
  setSessionCookie(res, token);
  return res;
}

const clientIp = (req: Request) => {
  const ip = trustedIp(req);
  return ip === "bilinmiyor" ? "yerel" : ip;
};

/** Hiç kullanıcı yoksa giriş sayfası "İlk hesabı oluştur" gösterir; kurulum anahtarı gerekir. */
export async function GET() {
  return json({ needsSetup: (await userCount()) === 0, setupEnabled: Boolean(process.env.SETUP_TOKEN?.trim()) });
}

/** Giriş; kullanıcı yoksa { setup: true, setupToken } ile ilk hesabı oluşturur ve oturum açar. */
export async function POST(req: Request) {
  const b = await body<{ username?: string; password?: string; displayName?: string; setup?: boolean; setupToken?: string }>(req);
  if (!sessionSecret()) return json({ error: NO_SECRET }, 500);
  const ip = clientIp(req);
  try {
    if (b.setup) {
      await countAttempt(`kurulum|${ip}`);
      if ((await userCount()) > 0) return json({ error: "Hesap zaten oluşturulmuş" }, 400);
      const token = process.env.SETUP_TOKEN?.trim();
      if (!token) {
        return json({ error: "İlk hesap kurulumu kapalı: sunucuda SETUP_TOKEN tanımlı değil. Ortam değişkenlerine SETUP_TOKEN ekleyip yeniden yayınla." }, 403);
      }
      if (!safeEqual(String(b.setupToken ?? ""), token)) return json({ error: "Kurulum anahtarı yanlış" }, 403);
      try {
        const user = await createUser(b);
        await clearAttempts(`kurulum|${ip}`);
        return await startSession(user);
      } catch (e) {
        return json({ error: (e as Error).message }, 400);
      }
    }
    const key = `giris|${ip}|${String(b.username ?? "").trim().toLowerCase().slice(0, 64)}`;
    await countAttempt(key);
    const user = await verifyLogin(b.username ?? "", b.password ?? "");
    if (!user) return json({ error: "Kullanıcı adı ya da şifre yanlış" }, 401);
    await clearAttempts(key);
    return startSession(user);
  } catch (e) {
    if (e instanceof LockedError) {
      const res = json({ error: e.message }, 429);
      res.headers.set("Retry-After", String(Math.ceil(e.retryAfterSec)));
      return res;
    }
    throw e;
  }
}

/** Çıkış; ?all=1 ile bu kullanıcının tüm oturumları (diğer cihazlar dahil) geçersiz kılınır. */
export async function DELETE(req: Request) {
  if (new URL(req.url).searchParams.get("all")) {
    const id = await sessionUserId(req);
    if (id) await bumpSessionVersion(id);
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(AUTH_COOKIE);
  return res;
}
