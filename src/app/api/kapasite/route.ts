import { json, route } from "@/lib/http";
import { dayCapacityFor } from "@/lib/kapasite";

export const dynamic = "force-dynamic";

/** ?offset=0 (bugün) ya da 1 (yarın): kapasite seviyesi, Türkçe mesajlar, taşarsa kaldırılabilecek işler. */
export const GET = route(async (req) => {
  const offset = Number(new URL(req.url).searchParams.get("offset")) === 1 ? 1 : 0;
  return json(await dayCapacityFor(offset));
});
