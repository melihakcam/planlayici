import { all, get, nowIso, run, uid } from "./db";
import { bearer, hashToken, looksLikeToken, newToken, tokenMatches } from "./tokenutil";

export type CaptureToken = { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null };

const MAX_TOKENS = 5;

export const listTokens = () =>
  all<CaptureToken>("SELECT id, name, prefix, created_at, last_used_at FROM capture_tokens WHERE user_id = @me ORDER BY created_at DESC LIMIT 20");

/** Yeni anahtar oluşturur; düz metin yalnızca bu dönüşte vardır, veritabanında özeti saklanır. */
export async function createToken(name: string): Promise<CaptureToken & { token: string }> {
  const n = (await get<{ n: number }>("SELECT COUNT(*)::int AS n FROM capture_tokens WHERE user_id = @me"))?.n ?? 0;
  if (Number(n) >= MAX_TOKENS) throw new Error(`En fazla ${MAX_TOKENS} anahtar oluşturulabilir; önce birini iptal et`);
  const token = newToken();
  const row = { id: uid(), name: (name || "Anahtar").trim().slice(0, 40) || "Anahtar", prefix: token.slice(0, 8), created_at: nowIso() };
  await run(
    "INSERT INTO capture_tokens (id, user_id, name, prefix, token_hash, created_at) VALUES (@id, @me, @name, @prefix, @hash, @created_at)",
    { ...row, hash: hashToken(token) },
  );
  return { ...row, last_used_at: null, token };
}

export async function revokeToken(id: string) {
  return (await run("DELETE FROM capture_tokens WHERE id = ? AND user_id = @me", [id])).changes;
}

/** İstekteki Bearer anahtarının sahibi (geçersizse null). Kullanıcı bağlamı olmadan çalışır; bu yüzden "@me" kullanmaz. */
export async function userForToken(header: string | null): Promise<string | null> {
  const token = bearer(header);
  if (!token || !looksLikeToken(token)) return null;
  const hash = hashToken(token);
  const row = await get<{ id: string; user_id: string; token_hash: string }>(
    "SELECT c.id, c.user_id, c.token_hash FROM capture_tokens c JOIN users u ON u.id = c.user_id WHERE c.token_hash = ?",
    [hash],
  );
  if (!row || !tokenMatches(token, row.token_hash)) return null;
  await run("UPDATE capture_tokens SET last_used_at = ? WHERE id = ?", [nowIso(), row.id]);
  return row.user_id;
}

/** Son bir dakikada eklentiden gelen kayıt sayısı (hız sınırı için). */
export async function recentCaptureCount(userId: string): Promise<number> {
  const r = await get<{ n: number }>(
    "SELECT COUNT(*)::int AS n FROM inbox_items WHERE user_id = ? AND source = 'eklenti' AND created_at > ?",
    [userId, new Date(Date.now() - 60_000).toISOString()],
  );
  return Number(r?.n ?? 0);
}
