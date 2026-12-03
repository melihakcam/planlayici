import { get, nowIso, run } from "./db";

/** Zamanlayıcı çalışmalarının (cron, tick) son zamanı; /api/health'te gösterilir. */
export async function markRun(key: "last_cron" | "last_tick", info = "") {
  await run(
    `INSERT INTO app_state (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
    [key, info, nowIso()],
  ).catch(() => {});
}

export async function lastRun(key: "last_cron" | "last_tick") {
  const r = await get<{ value: string; updated_at: string }>("SELECT value, updated_at FROM app_state WHERE key = ?", [key]);
  return r ? { at: r.updated_at, info: r.value } : null;
}
