import { ConnectorError } from "./types.ts";

export const FETCH_TIMEOUT_MS = 8000;

/** Zaman aşımlı JSON isteği. Hata iletilerine asla anahtar konmaz. */
export async function getJson<T = unknown>(url: string, init: RequestInit = {}, f: typeof fetch = fetch): Promise<T> {
  let res: Response;
  try {
    res = await f(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), cache: "no-store" });
  } catch (e) {
    const timeout = (e as Error).name === "TimeoutError" || (e as Error).name === "AbortError";
    throw new ConnectorError(timeout ? "Servis zamanında yanıt vermedi" : "Servise ulaşılamadı");
  }
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!res.ok) {
    const d = data as { error?: { message?: string } | string; message?: string; err?: string } | undefined;
    const msg = (typeof d?.error === "object" ? d.error?.message : d?.error) || d?.message || d?.err || `Servis hatası (${res.status})`;
    throw new ConnectorError(String(msg).slice(0, 200), res.status);
  }
  return data as T;
}

/** Tek satır, kontrol karakterleri temiz, en çok n karakter. */
export function clean(s: unknown, n: number): string {
  return String(s ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);
}

/** Unix ms → YYYY-MM-DD (verilen saat dilimine göre) */
export function msToYmd(ms: number, tz = process.env.APP_TIMEZONE || "Europe/Istanbul"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

export const maxIso = (a: string | null, b: string | null) => (!a ? b : !b ? a : a >= b ? a : b);
