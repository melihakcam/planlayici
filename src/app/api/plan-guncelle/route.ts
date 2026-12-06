import { body, json, route } from "@/lib/http";
import { blokTut, planiGuncelle } from "@/lib/plan-guncelle";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Tek planlama eylemi: kaymaları uygular, bekleyen blokları yerleştirir, hedefleri dağıtır.
 * { tut: [blokId] } → bu blokları bir daha taşıma (önce işlenir).
 */
export const POST = route(async (req) => {
  const b = await body<{ tut?: string[]; sadeceTut?: boolean }>(req);
  if (Array.isArray(b.tut) && b.tut.length) await blokTut(b.tut.map(String));
  if (b.sadeceTut) return json({ ok: true });
  return json(await planiGuncelle());
});
