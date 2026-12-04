import { all, get, me, nowIso, run, runAs, uid } from "../db";
import { getTask, createTask, updateTask } from "../tasks";
import { listUsers } from "../users";
import { decryptCreds, encryptCreds } from "./crypto";
import { CONNECTORS, isService } from "./index";
import { planItems, type KnownMap } from "./plan";
import { ConnectorError, MAX_ITEMS, SYNC_EVERY_MS, type ConnectorCtx, type ConnectorItem, type ServiceId } from "./types";

type Row = {
  user_id: string;
  service: string;
  credentials: string;
  config: string;
  cursor: string | null;
  last_sync_ms: number | null;
  last_attempt_ms: number | null;
  last_error: string | null;
};

export type ConnectionStatus = {
  service: ServiceId;
  lastSyncMs: number | null;
  lastError: string | null;
  config: Record<string, string>;
};

const SYNC_TIMEOUT_MS = 25_000;
const parse = (s: string): Record<string, string> => {
  try {
    return JSON.parse(s) as Record<string, string>;
  } catch {
    return {};
  }
};

/** Geçerli kullanıcının bağlantıları (kimlik bilgisi içermez). */
export async function listConnections(): Promise<ConnectionStatus[]> {
  const rows = await all<Row>("SELECT * FROM connections WHERE user_id = @me");
  return rows
    .filter((r) => isService(r.service))
    .map((r) => ({
      service: r.service as ServiceId,
      lastSyncMs: r.last_sync_ms == null ? null : Number(r.last_sync_ms),
      lastError: r.last_error,
      config: parse(r.config),
    }));
}

export async function saveConnection(service: ServiceId, creds: Record<string, string>, config: Record<string, string>) {
  await run(
    `INSERT INTO connections (user_id, service, credentials, config, cursor, last_sync_ms, last_attempt_ms, last_error, created_at)
     VALUES (@me, @service, @cred, @config, NULL, NULL, NULL, NULL, @now)
     ON CONFLICT (user_id, service) DO UPDATE SET credentials = @cred, config = @config, cursor = NULL, last_error = NULL`,
    { service, cred: encryptCreds(creds), config: JSON.stringify(config), now: nowIso() },
  );
}

export async function updateConfig(service: ServiceId, config: Record<string, string>) {
  await run("UPDATE connections SET config = ?, cursor = NULL WHERE user_id = @me AND service = ?", [JSON.stringify(config), service]);
}

/** Bağlantıyı siler; Google için yenileme anahtarı iptal edilmeye çalışılır. İçe aktarılan görevler/kutu öğeleri kalır. */
export async function removeConnection(service: ServiceId) {
  const row = await get<Row>("SELECT * FROM connections WHERE user_id = @me AND service = ?", [service]);
  if (row && (service === "gmail" || service === "drive")) {
    try {
      const c = decryptCreds(row.credentials);
      if (c.refresh_token) {
        await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(c.refresh_token)}`, {
          method: "POST",
          signal: AbortSignal.timeout(5000),
        });
      }
    } catch {
      // iptal edilemese de yerel kayıt silinir
    }
  }
  await run("DELETE FROM connections WHERE user_id = @me AND service = ?", [service]);
}

async function knownMap(service: ServiceId, ids: string[]): Promise<KnownMap> {
  const map: KnownMap = new Map();
  if (!ids.length) return map;
  const rows = await all<{ external_id: string; local_id: string | null }>(
    `SELECT external_id, local_id FROM connector_items WHERE user_id = @me AND service = ? AND external_id IN (${ids.map(() => "?").join(",")})`,
    [service, ...ids],
  );
  for (const r of rows) map.set(r.external_id, r.local_id);
  return map;
}

async function insertInbox(service: ServiceId, it: ConnectorItem): Promise<string> {
  const id = uid();
  await run("INSERT INTO inbox_items (id, user_id, text, source, created_at, url) VALUES (@id, @me, @text, @source, @now, @url)", {
    id,
    text: it.title.slice(0, 2000),
    source: service,
    now: nowIso(),
    url: it.url,
  });
  return id;
}

async function applyItems(service: ServiceId, items: ConnectorItem[]) {
  const ids = items.map((i) => i.externalId).filter(Boolean);
  const known = await knownMap(service, ids);
  const { create, update } = planItems(items, known, MAX_ITEMS);
  let imported = 0;
  for (const it of create) {
    // Önce kimlik "sahiplenilir": eşzamanlı iki eşitleme aynı öğeyi iki kez oluşturamaz.
    const claim = await run(
      "INSERT INTO connector_items (user_id, service, external_id, kind, created_at) VALUES (@me, @service, @ext, @kind, @now) ON CONFLICT DO NOTHING",
      { service, ext: it.externalId, kind: it.kind, now: nowIso() },
    );
    if (!claim.changes) continue;
    try {
      let localId: string;
      if (it.kind === "task") {
        const t = await createTask({ title: it.title, due: it.due ?? null, notes: `Kaynak: ${it.url}` });
        localId = t.id;
        if (it.done) await updateTask(t.id, { status: "done" });
      } else {
        localId = await insertInbox(service, it);
      }
      await run("UPDATE connector_items SET local_id = ? WHERE user_id = @me AND service = ? AND external_id = ?", [localId, service, it.externalId]);
      imported++;
    } catch (e) {
      await run("DELETE FROM connector_items WHERE user_id = @me AND service = ? AND external_id = ?", [service, it.externalId]);
      throw e;
    }
  }
  for (const { item, localId } of update) {
    const cur = await getTask(localId);
    if (!cur) continue; // kullanıcı silmiş
    const patch: { title?: string; due?: string | null; status?: "done" } = {};
    if (cur.title !== item.title) patch.title = item.title;
    if ((cur.due ?? null) !== (item.due ?? null)) patch.due = item.due ?? null;
    if (item.done && cur.status !== "done") patch.status = "done";
    if (Object.keys(patch).length) await updateTask(localId, patch);
  }
  return imported;
}

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new ConnectorError("Eşitleme zaman aşımına uğradı")), ms))]);

const msg = (e: unknown) => (e instanceof Error ? e.message : "Bilinmeyen hata").slice(0, 300);

/** Geçerli kullanıcı için tek bağlantıyı eşitler. Hata dışarı fırlamaz; durum satıra yazılır. */
export async function syncConnection(service: ServiceId, now = Date.now()): Promise<{ imported: number; error: string | null }> {
  const row = await get<Row>("SELECT * FROM connections WHERE user_id = @me AND service = ?", [service]);
  if (!row) return { imported: 0, error: "Bağlantı yok" };
  try {
    const ctx: ConnectorCtx = {
      userId: me(),
      creds: decryptCreds(row.credentials),
      config: parse(row.config),
      since: row.cursor,
      known: async (ids) => new Set((await knownMap(service, ids)).keys()),
      saveCreds: async (c) => {
        await run("UPDATE connections SET credentials = ? WHERE user_id = @me AND service = ?", [encryptCreds(c), service]);
      },
    };
    const res = await withTimeout(CONNECTORS[service].fetchNew(ctx), SYNC_TIMEOUT_MS);
    const imported = await applyItems(service, res.items);
    await run("UPDATE connections SET cursor = ?, last_sync_ms = ?, last_attempt_ms = ?, last_error = NULL WHERE user_id = @me AND service = ?", [
      res.cursor ?? row.cursor,
      now,
      now,
      service,
    ]);
    return { imported, error: null };
  } catch (e) {
    const error = msg(e);
    await run("UPDATE connections SET last_attempt_ms = ?, last_error = ? WHERE user_id = @me AND service = ?", [now, error, service]).catch(() => {});
    return { imported: 0, error };
  }
}

/**
 * Tick içinden: son denemesinin üzerinden 15 dakika geçen bağlantıları eşitler.
 * Bir servisin hatası ötekileri etkilemez; toplam süre bütçesi aşılırsa kalanlar sonraki tick'e kalır.
 */
export async function syncDueConnections(now = Date.now(), budgetMs = 40_000) {
  const stop = Date.now() + budgetMs;
  const rows = await all<{ user_id: string; service: string }>(
    `SELECT user_id, service FROM connections WHERE last_attempt_ms IS NULL OR last_attempt_ms <= ?
     ORDER BY COALESCE(last_attempt_ms, 0) LIMIT 30`,
    [now - SYNC_EVERY_MS],
  );
  const live = new Set((await listUsers()).map((u) => u.id));
  let synced = 0;
  let failed = 0;
  let imported = 0;
  for (const r of rows) {
    if (Date.now() > stop) break;
    if (!isService(r.service) || !live.has(r.user_id)) continue;
    const res = await runAs(r.user_id, () => syncConnection(r.service as ServiceId, now)).catch((e) => ({ imported: 0, error: msg(e) }));
    synced++;
    imported += res.imported;
    if (res.error) failed++;
  }
  return { synced, failed, imported };
}
