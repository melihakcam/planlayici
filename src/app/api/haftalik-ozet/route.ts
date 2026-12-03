import { weeklySummary } from "@/lib/analiz";
import { json, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => json(await weeklySummary(Number(new URL(req.url).searchParams.get("offset")) || 0)));
