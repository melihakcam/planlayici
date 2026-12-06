import { currentGap, fillGap } from "@/lib/bosluk";
import { body, json, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async () => json({ gap: await currentGap() }));
export const POST = route(async (req) => json(await fillGap(String((await body<{ taskId?: string }>(req)).taskId ?? ""))));
