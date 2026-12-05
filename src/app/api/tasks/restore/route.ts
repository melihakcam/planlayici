import { body, json, route } from "@/lib/http";
import { restoreTask } from "@/lib/tasks";

export const dynamic = "force-dynamic";

/** Silinen görevi olduğu gibi geri getirir. */
export const POST = route(async (req) => json(await restoreTask(String((await body<{ id?: string }>(req)).id ?? ""))));
