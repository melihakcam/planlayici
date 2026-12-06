import { closingDate, closingFor, dayTimeline, saveClosingNote } from "@/lib/analiz";
import { body, json, route } from "@/lib/http";
import { generateBrief } from "@/lib/ozet";

export const dynamic = "force-dynamic";

/** ?date=YYYY-MM-DD (yoksa öznel gün) → günün biten ve devreden işleri, kapanış notu. */
export const GET = route(async (req) => {
  const date = await closingDate(new URL(req.url).searchParams.get("date"));
  const [closing, timeline] = await Promise.all([closingFor(date), dayTimeline(date)]);
  return json({ ...closing, timeline });
});

/** { date?, note } → tek satır kapanış notu. */
export const PUT = route(async (req) => {
  const b = await body<{ date?: string; note?: string }>(req);
  const date = await closingDate(b.date);
  await saveClosingNote(date, String(b.note ?? ""));
  // Gün kapanınca akşam özeti de güncellenir (bildirim tick'ten gider)
  await generateBrief("aksam", Date.now(), date).catch((e) => console.error("[özet]", e));
  return json({ ok: true });
});
