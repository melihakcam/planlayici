import { applyBalance, weekBalance } from "@/lib/denge";
import { json, route } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = route(async () => json(await weekBalance()));
export const POST = route(async () => json(await applyBalance()));
