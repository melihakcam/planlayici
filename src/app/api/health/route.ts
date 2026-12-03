import { all, get } from "@/lib/db";
import { hasCronSecret, sessionSecret } from "@/lib/auth";
import { lastRun } from "@/lib/health";
import { json, sessionUserId } from "@/lib/http";

export const dynamic = "force-dynamic";

type GRow = { user_id: string; username: string | null; connected: boolean; needs_reconnect: number; last_sync: string | null };

/**
 * Sağlık denetimi: veritabanı, Google bağlantısı, son senkron ve zamanlayıcı çalışmaları.
 * Giriş yapmış kullanıcıya kendi durumu; CRON_SECRET ile çağıranlara tüm kullanıcıların durumu döner.
 * Hiçbir anahtar ya da şifre içermez.
 */
export async function GET(req: Request) {
  const all_users = hasCronSecret(req);
  const userId = all_users ? null : await sessionUserId(req);
  if (!all_users && !userId) return json({ error: "Giriş gerekli" }, 401);

  const t0 = Date.now();
  let db: { ok: boolean; latencyMs: number | null; error?: string };
  try {
    await get("SELECT 1 AS ok");
    db = { ok: true, latencyMs: Date.now() - t0 };
  } catch (e) {
    db = { ok: false, latencyMs: null, error: (e as Error).message };
  }

  let google: { user?: string | null; status: string; lastSync: string | null }[] = [];
  let cron = null;
  let tick = null;
  if (db.ok) {
    const rows = await all<GRow>(
      `SELECT g.user_id, u.username, g.refresh_token IS NOT NULL AS connected, g.needs_reconnect, g.last_sync
       FROM google_account g LEFT JOIN users u ON u.id = g.user_id ${userId ? "WHERE g.user_id = ?" : ""}`,
      userId ? [userId] : [],
    );
    const state = (r: GRow) => (r.connected ? "connected" : r.needs_reconnect ? "needs_reconnect" : "not_connected");
    google = rows.map((r) => ({ ...(all_users ? { user: r.username } : {}), status: state(r), lastSync: r.last_sync }));
    if (!rows.length && userId) google = [{ status: "not_connected", lastSync: null }];
    [cron, tick] = await Promise.all([lastRun("last_cron"), lastRun("last_tick")]);
  }
  const ok = db.ok && google.every((g) => g.status !== "needs_reconnect");
  return json(
    {
      ok,
      at: new Date().toISOString(),
      db,
      google,
      lastCron: cron?.at ?? null,
      lastTick: tick?.at ?? null,
      sessionConfigured: Boolean(sessionSecret()),
    },
    db.ok ? 200 : 503,
  );
}
