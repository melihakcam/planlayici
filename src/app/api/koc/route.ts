import { getCoach } from "@/lib/analiz";
import { json, route } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Kural tabanlı koç cümleleri; ?max=2 ile Bugün ekranı için kısaltılır. */
export const GET = route(async (req) => {
  const max = Math.min(6, Math.max(1, Number(new URL(req.url).searchParams.get("max")) || 6));
  const c = await getCoach();
  return json({ sentences: c.sentences.slice(0, max), answered: c.answered });
});
