import { createHash, randomBytes } from "node:crypto";
import { safeEqual } from "./auth";

export const TOKEN_PREFIX = "plk_";

/** Yeni rastgele yakalama anahtarı (yalnızca oluşturulurken bir kez gösterilir). */
export function newToken(): string {
  return TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

/** Anahtarın veritabanında saklanan biçimi: SHA-256 özeti (anahtar zaten yüksek entropili, yavaş özet gerekmez). */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export const looksLikeToken = (s: string) => /^plk_[A-Za-z0-9_-]{43}$/.test(s);

/** Sabit sürede, anahtarı saklanan özetle karşılaştırır. */
export function tokenMatches(token: string, storedHash: string): boolean {
  return safeEqual(hashToken(token), storedHash);
}

/** "Authorization: Bearer <anahtar>" başlığından anahtarı çıkarır. */
export function bearer(header: string | null): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec((header ?? "").trim());
  return m ? m[1] : null;
}

/** CORS: yalnızca tarayıcı eklentisi kaynakları (chrome-extension://<32 harf>). */
export const isExtensionOrigin = (o: string | null): o is string => !!o && /^chrome-extension:\/\/[a-p]{32}$/.test(o);

/**
 * Hız sınırı için istemci IP'si. Sahteleştirilebilen ilk x-forwarded-for değeri yerine
 * platformun koyduğu x-real-ip, yoksa en sondaki (en yakın vekil) adım kullanılır.
 */
export function trustedIp(req: { headers: { get(name: string): string | null } }): string {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const hops = (req.headers.get("x-forwarded-for") ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  return hops[hops.length - 1] || "bilinmiyor";
}
