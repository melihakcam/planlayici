import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { all, batch, FIRST_USER_ID, get, nowIso, run, uid } from "./db";

export type User = { id: string; username: string; display_name: string };
type UserRow = User & { password_hash: string; created_at: string; session_version: number };

/** scrypt maliyeti: N = 2^17 (128 MiB bellek). Parametreler özetle birlikte saklanır; eski kayıtlar kendi parametreleriyle doğrulanır. */
const SCRYPT = { N: 1 << 17, r: 8, p: 1 };
const KEYLEN = 64;
export const MIN_PASSWORD = 10;
/** En fazla hesap sayısı (sahibi ve ikinci kişi). */
export const MAX_USERS = 2;

const scrypt = (pw: string, salt: Buffer, N: number, r: number, p: number, keylen: number) =>
  new Promise<Buffer>((res, rej) =>
    scryptCb(pw, salt, keylen, { N, r, p, maxmem: 256 * N * r + 32 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))),
  );

export async function hashPassword(pw: string) {
  const { N, r, p } = SCRYPT;
  const salt = randomBytes(16);
  return `scrypt$${N}$${r}$${p}$${salt.toString("hex")}$${(await scrypt(pw, salt, N, r, p, KEYLEN)).toString("hex")}`;
}

/** Biçim: scrypt$N$r$p$tuz$özet. Eski biçim (scrypt$tuz$özet) Node varsayılanlarıyla (N=16384, r=8, p=1) doğrulanır. */
async function verifyPassword(pw: string, stored: string) {
  const parts = stored.split("$");
  if (parts[0] !== "scrypt" || (parts.length !== 3 && parts.length !== 6)) return false;
  const [N, r, p] = parts.length === 6 ? parts.slice(1, 4).map(Number) : [16384, 8, 1];
  const [salt, hash] = parts.slice(-2);
  if (!salt || !hash || !(N >= 2 && r >= 1 && p >= 1) || N > 1 << 20 || (N & (N - 1)) !== 0) return false;
  const b = Buffer.from(hash, "hex");
  const a = await scrypt(pw, Buffer.from(salt, "hex"), N, r, p, b.length);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Var olmayan kullanıcıda da aynı maliyetli işi yapmak için sahte özet. */
const DUMMY_HASH = `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$00$${"00".repeat(KEYLEN)}`;

const clean = (u: UserRow): User => ({ id: u.id, username: u.username, display_name: u.display_name });

export async function listUsers(): Promise<User[]> {
  return all<User>("SELECT id, username, display_name FROM users ORDER BY created_at, username");
}

export async function userCount() {
  return (await get<{ n: number }>("SELECT COUNT(*) AS n FROM users"))!.n;
}

export async function getUser(id: string) {
  return get<User>("SELECT id, username, display_name FROM users WHERE id = ?", [id]);
}

/** Oturum çerezindeki kullanıcı hâlâ var mı ve çerezin sürümü güncel mi? */
export async function sessionValid(id: string, version: number) {
  const row = await get<{ session_version: number }>("SELECT session_version FROM users WHERE id = ?", [id]);
  return row !== undefined && Number(row.session_version) === version;
}

export async function sessionVersion(id: string) {
  return Number((await get<{ session_version: number }>("SELECT session_version FROM users WHERE id = ?", [id]))?.session_version ?? 0);
}

/** Kullanıcının tüm eski oturum çerezlerini geçersiz kılar; yeni sürümü döndürür. */
export async function bumpSessionVersion(id: string) {
  const r = await get<{ session_version: number }>(
    "UPDATE users SET session_version = session_version + 1 WHERE id = ? RETURNING session_version",
    [id],
  );
  return Number(r?.session_version ?? 0);
}

/** Şifre değiştirir ve eski oturumları düşürür; yeni oturum sürümünü döndürür. */
export async function changePassword(id: string, current: string, next: string) {
  const row = await get<UserRow>("SELECT * FROM users WHERE id = ?", [id]);
  const ok = await verifyPassword(current, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) throw new Error("Mevcut şifre yanlış");
  if (next.length < MIN_PASSWORD) throw new Error(`Şifre en az ${MIN_PASSWORD} karakter olmalı`);
  const hash = await hashPassword(next);
  const r = await get<{ session_version: number }>(
    "UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ? RETURNING session_version",
    [hash, id],
  );
  return Number(r?.session_version ?? 0);
}

/** Yeni kullanıcıya her kullanıcıda bulunan yalnızca uygulamada duran takvimler verilir. */
const LOCAL_CALENDARS = [
  ["local:okul", "Okul Ders Programı", "#3f51b5"],
  ["local:kurs", "Kurslar", "#0b8043"],
  ["local:plan", "Kişisel Plan", "#7c3aed"],
];

/**
 * Kullanıcı oluşturur. İlk kullanıcı "owner" kimliğini alır: önceki tek kullanıcılı dönemde
 * yazılmış tüm satırlar zaten bu kimlikle durduğu için hiçbir veri taşınmaz.
 */
export async function createUser(input: { username?: string; displayName?: string; password?: string }) {
  const username = (input.username ?? "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw new Error("Kullanıcı adı 3–30 karakter olmalı (harf, rakam, . _ -)");
  if ((input.password ?? "").length < MIN_PASSWORD) throw new Error(`Şifre en az ${MIN_PASSWORD} karakter olmalı`);
  if (await get("SELECT 1 FROM users WHERE username = ?", [username])) throw new Error("Bu kullanıcı adı alınmış");
  const first = (await userCount()) === 0;
  const id = first ? FIRST_USER_ID : uid();
  const hash = await hashPassword(input.password!);
  const display = input.displayName?.trim() || username;
  const calendars = first
    ? []
    : // İlk kullanıcının takvimleri göç öncesinden var; ötekiler için oluştur.
      LOCAL_CALENDARS.map(([cid, summary, color]) => ({
        sql: `INSERT INTO calendars (user_id, id, summary, color, access_role, is_primary, selected)
              VALUES (?, ?, ?, ?, 'local', 0, 1) ON CONFLICT (user_id, id) DO NOTHING`,
        args: [id, cid, summary, color],
      }));
  // Hesap sınırı veritabanı düzeyinde: her hesap 1..MAX_USERS arasında benzersiz bir yuva alır.
  // Eşzamanlı iki istek aynı yuvayı isterse biri benzersizlik hatası alır, sınırı aşamaz.
  for (let slot = 1; slot <= MAX_USERS; slot++) {
    try {
      await batch([
        {
          sql: "INSERT INTO users (id, username, display_name, password_hash, created_at, slot) VALUES (?, ?, ?, ?, ?, ?)",
          args: [id, username, display, hash, nowIso(), slot],
        },
        ...calendars,
      ]);
      return (await getUser(id))!;
    } catch (e) {
      const msg = (e as Error).message ?? "";
      if (/idx_users_slot|slot/i.test(msg) && /unique|duplicate/i.test(msg)) continue; // yuva dolu, sonrakini dene
      if (/username|users_pkey|unique|duplicate/i.test(msg)) throw new Error("Bu kullanıcı adı alınmış");
      throw e;
    }
  }
  throw new Error(`En fazla ${MAX_USERS} hesap açılabilir`);
}

// ---------------------------------------------------------------------------
// Giriş denemesi sınırı (IP + kullanıcı adı başına, veritabanında): 15 dakikada 5 yanlış denemeden sonra kilit.
// ---------------------------------------------------------------------------

const WINDOW_MS = 15 * 60_000;
const MAX_FAILS = 5;

export class LockedError extends Error {
  constructor(public retryAfterSec: number) {
    super(`Çok fazla başarısız deneme. ${Math.ceil(retryAfterSec / 60)} dakika sonra tekrar dene.`);
  }
}

/**
 * Denemeyi doğrulamadan ÖNCE sayar (paralel isteklerle sınır aşılamasın). Sınır aşıldıysa LockedError fırlatır.
 * Başarılı doğrulamadan sonra clearAttempts çağrılır.
 */
export async function countAttempt(key: string) {
  const now = Date.now();
  const k = key.slice(0, 200);
  const row = await get<{ fails: number; locked_until: number }>(
    `INSERT INTO login_attempts (key, fails, window_start, locked_until) VALUES (?, 1, ?, 0)
     ON CONFLICT (key) DO UPDATE SET
       fails = CASE WHEN login_attempts.locked_until > ? THEN login_attempts.fails
                    WHEN login_attempts.window_start < ? THEN 1 ELSE login_attempts.fails + 1 END,
       locked_until = CASE WHEN login_attempts.locked_until > ? THEN login_attempts.locked_until
                           WHEN login_attempts.window_start < ? THEN 0 ELSE login_attempts.locked_until END,
       window_start = CASE WHEN login_attempts.locked_until <= ? AND login_attempts.window_start < ? THEN ? ELSE login_attempts.window_start END
     RETURNING fails, locked_until`,
    [k, now, now, now - WINDOW_MS, now, now - WINDOW_MS, now, now - WINDOW_MS, now],
  );
  let locked = Number(row?.locked_until ?? 0);
  if (locked <= now && Number(row?.fails ?? 0) > MAX_FAILS) {
    locked = now + WINDOW_MS;
    await run("UPDATE login_attempts SET locked_until = ? WHERE key = ?", [locked, k]);
  }
  if (locked > now) throw new LockedError((locked - now) / 1000);
}

export const clearAttempts = (key: string) => run("DELETE FROM login_attempts WHERE key = ?", [key.slice(0, 200)]);

export async function verifyLogin(username: string, password: string): Promise<User | null> {
  const row = await get<UserRow>("SELECT * FROM users WHERE username = ?", [username.trim().toLowerCase()]);
  // Kullanıcı yokken de aynı işi yap (süre farkıyla kullanıcı adı sezdirme).
  const ok = await verifyPassword(password, row?.password_hash ?? DUMMY_HASH);
  return row && ok ? clean(row) : null;
}
