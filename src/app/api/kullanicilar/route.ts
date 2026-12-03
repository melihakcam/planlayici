import { me } from "@/lib/db";
import { makeSession } from "@/lib/auth";
import { body, json, route, setSessionCookie } from "@/lib/http";
import { changePassword, clearAttempts, countAttempt, createUser, listUsers } from "@/lib/users";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Giriş yapmış kullanıcı ve tüm kullanıcıların kısa listesi (atama etiketleri için). */
export const GET = route(async () => json({ me: me(), users: await listUsers() }));

/** İkinci hesabı oluşturur. */
export const POST = route(async (req) => {
  const b = await body<{ username?: string; displayName?: string; password?: string }>(req);
  return json(await createUser(b));
});

/** Şifre değiştirir; eski tüm oturumlar düşer, bu cihazın oturumu yenilenir. */
export const PATCH = route(async (req) => {
  const b = await body<{ currentPassword?: string; newPassword?: string }>(req);
  const id = me();
  await countAttempt(`sifre|${id}`); // mevcut şifreyi deneme yanılmayla bulmayı sınırla
  const version = await changePassword(id, b.currentPassword ?? "", b.newPassword ?? "");
  await clearAttempts(`sifre|${id}`);
  const token = await makeSession(id, version);
  if (!token) throw new Error("SESSION_SECRET tanımlı değil");
  const res = NextResponse.json({ ok: true });
  setSessionCookie(res, token);
  return res;
});
