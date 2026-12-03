import { NextResponse } from "next/server";
import { AUTH_COOKIE, cookieValue, readSession } from "./auth";
import { runAs } from "./db";

export type IdCtx = { params: Promise<{ id: string }> };

export const json = (data: unknown, status = 200) => NextResponse.json(data ?? { ok: true }, { status });

/** İstekteki oturum çerezinden kullanıcı id'si (yoksa null). */
export const sessionUserId = (req: Request) => readSession(cookieValue(req.headers.get("cookie"), AUTH_COOKIE));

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
