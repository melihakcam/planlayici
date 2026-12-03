export const AUTH_COOKIE = "planlayici_oturum";
export const SESSION_DAYS = 365;

const enc = new TextEncoder();

/** İmza anahtarı: SESSION_SECRET, yoksa CRON_SECRET. Üretimde ikisi de yoksa giriş kapalıdır. */
export function sessionSecret(): string | null {
  const s = process.env.SESSION_SECRET || process.env.CRON_SECRET;
  if (s) return s;
  return process.env.NODE_ENV === "production" ? null : "yerel-gelistirme-anahtari";
}

const toHex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

async function sign(data: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

/** Sabit sürede karşılaştırma */
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Oturum çerezi değeri: "<kullanıcı>.<bitiş ms>.<HMAC imza>". Edge ve Node'da çalışır. */
export async function makeSession(userId: string): Promise<string | null> {
  const secret = sessionSecret();
  if (!secret) return null;
  const payload = `${userId}.${Date.now() + SESSION_DAYS * 864e5}`;
  return `${payload}.${await sign(payload, secret)}`;
}

/** Geçerli bir oturumun kullanıcı id'sini döndürür; değilse null. */
export async function readSession(value: string | undefined | null): Promise<string | null> {
  const secret = sessionSecret();
  if (!secret || !value) return null;
  const i = value.lastIndexOf(".");
  if (i < 0) return null;
  const payload = value.slice(0, i);
  if (!same(await sign(payload, secret), value.slice(i + 1))) return null;
  const j = payload.lastIndexOf(".");
  if (j < 0 || Number(payload.slice(j + 1)) < Date.now()) return null;
  return payload.slice(0, j);
}

export function cookieValue(header: string | null, name: string) {
  for (const part of (header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

/** CRON_SECRET taşıyan (Bearer ya da ?key=) istek mi? */
export function hasCronSecret(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}` || new URL(req.url).searchParams.get("key") === secret;
}
