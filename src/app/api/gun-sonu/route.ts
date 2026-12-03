import { closingDate, closingFor, saveClosingNote } from "@/lib/analiz";
import { body, json, route } from "@/lib/http";

export const dynamic = "force-dynamic";

/** ?date=YYYY-MM-DD (yoksa öznel gün) → günün biten ve devreden işleri, kapanış notu. */
export const GET = route(async (req) => json(await closingFor(await closingDate(new URL(req.url).searchParams.get("date")))));

/** { date?, note } → tek satır kapanış notu. */
export const PUT = route(async (req) => {
  const b = await body<{ date?: string; note?: string }>(req);
  await saveClosingNote(await closingDate(b.date), String(b.note ?? ""));
  return json({ ok: true });
});
