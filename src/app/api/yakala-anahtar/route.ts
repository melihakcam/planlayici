import { body, json, route } from "@/lib/http";
import { createToken, listTokens } from "@/lib/tokens";

export const dynamic = "force-dynamic";

export const GET = route(async () => json(await listTokens()));
/** Yeni anahtar: düz metin yalnızca bu yanıtta döner. */
export const POST = route(async (req) => json(await createToken(String((await body<{ name?: string }>(req)).name ?? "")), 201));
