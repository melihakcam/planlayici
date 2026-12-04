import { json, route } from "@/lib/http";
import { latestBrief } from "@/lib/ozet";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Bugün kartındaki "Günün özeti": öznel günün son özeti (yoksa null). */
export const GET = route(async () => json({ brief: await latestBrief() }));
