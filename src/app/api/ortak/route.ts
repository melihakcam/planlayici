import { addDays } from "@/lib/db";
import { json, route } from "@/lib/http";
import { freeSlotsOf, intersectSlots } from "@/lib/scheduler";
import { listUsers } from "@/lib/users";

export const dynamic = "force-dynamic";

/**
 * "İkimizin ortak boş saatleri": her kullanıcının kendi ayarları ve kendi takvimine göre
 * boş saatleri hesaplanır, kesişimi döner. Ötekinin etkinlik ayrıntıları paylaşılmaz.
 */
export const GET = route(async (req) => {
  const days = Math.min(7, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 3));
  const from = Date.now();
  const users = await listUsers();
  let common = null as { start: number; end: number }[] | null;
  for (const u of users) {
    const slots = await freeSlotsOf(u.id, from, days);
    common = common ? intersectSlots(common, slots) : slots;
  }
  return json({
    users,
    days,
    until: addDays(new Date(from), days).toISOString(),
    slots: (users.length > 1 ? (common ?? []) : []).map((s) => ({
      start: new Date(s.start).toISOString(),
      end: new Date(s.end).toISOString(),
    })),
  });
});
