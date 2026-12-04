import { body, json, route } from "@/lib/http";
import { applyUndo, listUndo } from "@/lib/undo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Geri alınabilir otomatik değişiklikler (24 saat içindeki, kullanılmamış olanlar). */
export const GET = route(async () => json({ items: await listUndo() }));

/** { id } → otomatik değişikliği geri alır. */
export const POST = route(async (req) => {
  const b = await body<{ id?: string }>(req);
  if (typeof b.id !== "string" || !b.id) return json({ error: "Geri alınacak değişiklik seçilmedi" }, 400);
  return json(await applyUndo(b.id));
});
