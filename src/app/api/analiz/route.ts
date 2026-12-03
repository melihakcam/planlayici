import { getAnalysis } from "@/lib/analiz";
import { json, route } from "@/lib/http";

export const dynamic = "force-dynamic";

/** ?days=7|14|30|90&mode=saat|gun → planlanan/gerçekleşen, tahmin sapması, enerji-odak ısı haritası. */
export const GET = route(async (req) => {
  const q = new URL(req.url).searchParams;
  const days = Math.min(90, Math.max(7, Number(q.get("days")) || 14));
  return json(await getAnalysis(days, q.get("mode") === "gun" ? "gun" : "saat"));
});
