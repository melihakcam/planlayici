import { json, route } from "@/lib/http";
import { getSeri } from "@/lib/seri";

export const dynamic = "force-dynamic";

/** Planlama ve gün sonu kapanışı serileri */
export const GET = route(async () => json(await getSeri()));
