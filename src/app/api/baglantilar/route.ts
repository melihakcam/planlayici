import { json, route } from "@/lib/http";
import { overview } from "@/lib/connectors/service";

export const dynamic = "force-dynamic";

export const GET = route(async () => json(await overview()));
