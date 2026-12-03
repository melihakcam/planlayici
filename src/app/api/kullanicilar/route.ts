import { me } from "@/lib/db";
import { body, json, route } from "@/lib/http";
import { createUser, listUsers } from "@/lib/users";

export const dynamic = "force-dynamic";

/** En fazla iki hesap: sahibi ve ikinci kişi. */
const MAX_USERS = 2;

/** Giriş yapmış kullanıcı ve tüm kullanıcıların kısa listesi (atama etiketleri için). */
export const GET = route(async () => json({ me: me(), users: await listUsers() }));

/** İkinci hesabı oluşturur. */
export const POST = route(async (req) => {
  if ((await listUsers()).length >= MAX_USERS) throw new Error("En fazla iki hesap açılabilir");
  const b = await body<{ username?: string; displayName?: string; password?: string }>(req);
  return json(await createUser(b));
});
