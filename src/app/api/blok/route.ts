import { body, json, route } from "@/lib/http";
import { listOutcomes, recordOutcome, type Outcome } from "@/lib/outcomes";

export const dynamic = "force-dynamic";

/** ?from=<ms>&to=<ms> aralığındaki blok sonuçları (bitti / yarım / yapmadım). */
export const GET = route(async (req) => {
  const q = new URL(req.url).searchParams;
  const from = Number(q.get("from")) || 0;
  const to = Number(q.get("to")) || Date.now() + 864e5;
  return json(await listOutcomes(from, to));
});

/** { eventId, outcome: "done" | "partial" | "skipped", remainingMin? } → blok sonucunu kaydet (bildirim düğmeleri de burayı çağırır). */
export const POST = route(async (req) => {
  const b = await body<{ eventId?: string; outcome?: Outcome; remainingMin?: number }>(req);
  if (!b.eventId || !b.outcome) return json({ error: "eventId ve outcome gerekli" }, 400);
  return json(await recordOutcome(b.eventId, b.outcome, b.remainingMin));
});
