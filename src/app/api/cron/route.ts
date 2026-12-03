import { hasCronSecret } from "@/lib/auth";
import { FIRST_USER_ID, get, runAs } from "@/lib/db";
import { syncNow } from "@/lib/events";
import { markRun } from "@/lib/health";
import { json } from "@/lib/http";
import { listUsers } from "@/lib/users";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Vercel Cron ile günde bir çağrılır: Supabase ücretsiz projesinin
 * hareketsizlikten duraklatılmasını önler ve her kullanıcının Google Takvim'ini senkronlar.
 */
export async function GET(req: Request) {
  if (!hasCronSecret(req)) return json({ error: "Yetkisiz" }, 401);
  await get("SELECT 1 AS ok");
  const sync: Record<string, string> = {};
  // Henüz hesap açılmamışsa (dağıtımdan sonra ilk kurulum bekleniyorken) eski tek kullanıcılı
  // verinin sahibi "owner" kimliğiyle senkron çalışmaya devam eder; hesap açılınca aynı kimliği alır.
  const users = await listUsers();
  for (const u of users.length ? users : [{ id: FIRST_USER_ID, username: FIRST_USER_ID }]) {
    try {
      await runAs(u.id, () => syncNow());
      sync[u.username] = "tamam";
    } catch (e) {
      sync[u.username] = (e as Error).message;
    }
  }
  await markRun("last_cron", JSON.stringify(sync));
  return json({ ok: true, sync, at: new Date().toISOString() });
}
