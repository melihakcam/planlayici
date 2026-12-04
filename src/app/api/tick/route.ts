import { hasCronSecret } from "@/lib/auth";
import { markRun } from "@/lib/health";
import { json } from "@/lib/http";
import { syncDueConnections } from "@/lib/connectors/store";
import { pushReady, tick } from "@/lib/push";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Dış zamanlayıcı (cron-job.org) 5 dakikada bir çağırır ve tüm kullanıcılar için
 * zamanı gelen bildirimler gönderilir.
 * Yetki: "Authorization: Bearer <CRON_SECRET>" başlığı ya da ?key=<CRON_SECRET>.
 */
export async function GET(req: Request) {
  if (!hasCronSecret(req)) return json({ error: "Yetkisiz" }, 401);
  if (!pushReady()) return json({ error: "Bildirim anahtarları tanımlı değil" }, 500);
  // Önce bildirimler gider; bağlantı eşitlemesi kalan süreyle (~20 sn) çalışır ve hatası ötekini bozmaz.
  const r = await tick();
  const sync = await syncDueConnections().catch((e) => {
    console.error("[bağlantı eşitleme]", (e as Error).message);
    return { synced: 0, failed: 0, imported: 0 };
  });
  await markRun("last_tick", JSON.stringify({ ...r, sync }));
  return json({ ok: true, ...r, sync, at: new Date().toISOString() });
}
