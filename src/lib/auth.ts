export const AUTH_COOKIE = "planlayici_oturum";
export const SESSION_DAYS = 30;

const enc = new TextEncoder();

/** İmza anahtarı: yalnızca SESSION_SECRET. Yedek anahtar yoktur; tanımsızsa giriş kapalıdır. */
export function sessionSecret(): string | null {
  const s = process.env.SESSION_SECRET?.trim();
  return s ? s : null;
}

const toHex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

async function sign(data: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

/** Sabit sürede karşılaştırma (uzunluk farkı da sonuca katılır). */
export function safeEqual(a: string, b: string) {
  const n = Math.max(a.length, b.length);
  let r = a.length ^ b.length;
  for (let i = 0; i < n; i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return r === 0;
}

/**
 * Oturum çerezi değeri: "<kullanıcı>.<oturum sürümü>.<bitiş ms>.<HMAC imza>". Edge ve Node'da çalışır.
 * Sürüm, kullanıcının users.session_version değeriyle eşleşmezse çerez geçersizdir.
 */
export async function makeSession(userId: string, version: number): Promise<string | null> {
  const secret = sessionSecret();
  if (!secret) return null;
  const payload = `${userId}.${version}.${Date.now() + SESSION_DAYS * 864e5}`;
  return `${payload}.${await sign(payload, secret)}`;
}

/** İmzası ve süresi geçerli bir oturumun kullanıcı id'sini ve sürümünü döndürür; değilse null. */
export async function readSession(value: string | undefined | null): Promise<{ userId: string; version: number } | null> {
  const secret = sessionSecret();
  if (!secret || !value) return null;
  const parts = value.split(".");
  if (parts.length < 4) return null;
  const sig = parts.pop()!;
  const payload = parts.join(".");
  if (!safeEqual(await sign(payload, secret), sig)) return null;
  const exp = Number(parts.pop());
  const version = Number(parts.pop());
  const userId = parts.join(".");
  if (!userId || !Number.isInteger(version) || !(exp >= Date.now())) return null;
  return { userId, version };
}

export function cookieValue(header: string | null, name: string) {
  for (const part of (header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

/** CRON_SECRET taşıyan (Bearer ya da ?key=) istek mi? Sabit sürede karşılaştırılır. */
export function hasCronSecret(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const key = new URL(req.url).searchParams.get("key") ?? "";
  const a = safeEqual(bearer, secret);
  const b = safeEqual(key, secret);
  return a || b;
}
