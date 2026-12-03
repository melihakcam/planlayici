import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { all, batch, FIRST_USER_ID, get, nowIso, uid } from "./db";

export type User = { id: string; username: string; display_name: string };
type UserRow = User & { password_hash: string; created_at: string };

const scrypt = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((res, rej) => scryptCb(pw, salt, 64, (e, k) => (e ? rej(e) : res(k))));

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${(await scrypt(pw, salt)).toString("hex")}`;
}

async function verifyPassword(pw: string, stored: string) {
  const [kind, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const a = await scrypt(pw, Buffer.from(salt, "hex"));
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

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
  if ((input.password ?? "").length < 6) throw new Error("Şifre en az 6 karakter olmalı");
  if (await get("SELECT 1 FROM users WHERE username = ?", [username])) throw new Error("Bu kullanıcı adı alınmış");
  const first = (await userCount()) === 0;
  const id = first ? FIRST_USER_ID : uid();
  await batch([
    {
      sql: "INSERT INTO users (id, username, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
      args: [id, username, input.displayName?.trim() || username, await hashPassword(input.password!), nowIso()],
    },
    // İlk kullanıcının takvimleri göç öncesinden var; ötekiler için oluştur.
    ...(first
      ? []
      : LOCAL_CALENDARS.map(([cid, summary, color]) => ({
          sql: `INSERT INTO calendars (user_id, id, summary, color, access_role, is_primary, selected)
                VALUES (?, ?, ?, ?, 'local', 0, 1) ON CONFLICT (user_id, id) DO NOTHING`,
          args: [id, cid, summary, color],
        }))),
  ]);
  return (await getUser(id))!;
}

export async function verifyLogin(username: string, password: string): Promise<User | null> {
  const row = await get<UserRow>("SELECT * FROM users WHERE username = ?", [username.trim().toLowerCase()]);
  // Kullanıcı yokken de aynı işi yap (süre farkıyla kullanıcı adı sezdirme).
  const ok = await verifyPassword(password, row?.password_hash ?? "scrypt$00$00");
  return row && ok ? clean(row) : null;
}
