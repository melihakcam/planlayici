import { NextResponse } from "next/server";
import { AUTH_COOKIE, makeSession, SESSION_DAYS } from "@/lib/auth";
import { body, json } from "@/lib/http";
import { createUser, userCount, verifyLogin, type User } from "@/lib/users";

export const dynamic = "force-dynamic";

async function startSession(user: User) {
  const token = await makeSession(user.id);
  if (!token) return json({ error: "SESSION_SECRET (ya da CRON_SECRET) sunucuda tanımlı değil" }, 500);
  const res = NextResponse.json({ ok: true, user });
  res.cookies.set(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * SESSION_DAYS,
  });
  return res;
}

/** Hiç kullanıcı yoksa giriş sayfası "İlk hesabı oluştur" gösterir. */
export async function GET() {
  return json({ needsSetup: (await userCount()) === 0 });
}

/** Giriş; kullanıcı yoksa { setup: true } ile ilk hesabı oluşturur ve oturum açar. */
export async function POST(req: Request) {
  const b = await body<{ username?: string; password?: string; displayName?: string; setup?: boolean }>(req);
  if (b.setup) {
    if ((await userCount()) > 0) return json({ error: "Hesap zaten oluşturulmuş" }, 400);
    try {
      return await startSession(await createUser(b));
    } catch (e) {
      return json({ error: (e as Error).message }, 400);
    }
  }
  const user = await verifyLogin(b.username ?? "", b.password ?? "");
  if (!user) {
    // Deneme yanılmayı yavaşlat
    await new Promise((r) => setTimeout(r, 800));
    return json({ error: "Kullanıcı adı ya da şifre yanlış" }, 401);
  }
  return startSession(user);
}

/** Çıkış */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(AUTH_COOKIE);
  return res;
}
