import { closingFor, saveClosingNote } from "@/lib/analiz";
import { ymd } from "@/lib/db";
import { body, json, route } from "@/lib/http";

export const dynamic = "force-dynamic";

const valid = (d?: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : ymd(new Date()));

/** ?date=YYYY-MM-DD → günün biten ve devreden işleri, kapanış notu. */
export const GET = route(async (req) => json(await closingFor(valid(new URL(req.url).searchParams.get("date")))));

/** { date?, note } → tek satır kapanış notu. */
export const PUT = route(async (req) => {
  const b = await body<{ date?: string; note?: string }>(req);
  await saveClosingNote(valid(b.date), String(b.note ?? ""));
  return json({ ok: true });
});
