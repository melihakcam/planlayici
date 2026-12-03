import { addInbox, listInbox } from "@/lib/inbox";
import { body, json, route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async () => json(await listInbox()));
export const POST = route(async (req) => json(await addInbox(await body(req)), 201));
