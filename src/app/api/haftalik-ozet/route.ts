import { weeklySummary } from "@/lib/analiz";
import { json, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => json(await weeklySummary(Math.max(-52, Math.min(52, Math.trunc(Number(new URL(req.url).searchParams.get("offset"))) || 0)))));
