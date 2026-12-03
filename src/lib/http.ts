import { NextResponse } from "next/server";
import { AUTH_COOKIE, cookieValue, readSession, SESSION_DAYS } from "./auth";
import { runAs } from "./db";
import { sessionValid } from "./users";

export function setSessionCookie(res: NextResponse, token: string) {
  res.cookies.set(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * SESSION_DAYS,
  });
}

export type IdCtx = { params: Promise<{ id: string }> };

export const json = (data: unknown, status = 200) => NextResponse.json(data ?? { ok: true }, { status });

/**
 * İstekteki oturum çerezinden kullanıcı id'si (yoksa null). İmza ve süre kontrolünün yanında
 * kullanıcının hâlâ var olduğu ve çerezin oturum sürümünün güncel olduğu veritabanından doğrulanır.
 */
export async function sessionUserId(req: Request) {
  const s = await readSession(cookieValue(req.headers.get("cookie"), AUTH_COOKIE));
  return s && (await sessionValid(s.userId, s.version)) ? s.userId : null;
}

/**
 * Hataları JSON olarak döndüren rota sarmalayıcısı. Oturumdaki kullanıcıyı çözer ve işleyiciyi
 * onun adına çalıştırır; lib işlevleri geçerli kullanıcıyı db.ts'deki me() ile alır.
 */
export function route<C = unknown>(fn: (req: Request, ctx: C) => Promise<Response> | Response) {
  return async (req: Request, ctx: C) => {
    try {
      const userId = await sessionUserId(req);
      if (!userId) return json({ error: "Giriş gerekli" }, 401);
      return await runAs(userId, async () => fn(req, ctx));
    } catch (e) {
      console.error(e);
      return json({ error: (e as Error).message || "Beklenmeyen hata" }, 400);
    }
  };
}

export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}
