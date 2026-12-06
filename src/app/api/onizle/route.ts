import { body, json, route } from "@/lib/http";
import { fetchLinkInfo } from "@/lib/linkinfo";

export const dynamic = "force-dynamic";

/** Hızlı ekleme için bağlantının başlığı ve tarihleri (güvenli getirme linkinfo içinde). */
export const POST = route(async (req) => {
  const url = String((await body<{ url?: string }>(req)).url ?? "").slice(0, 1000);
  return json({ info: /^https?:\/\//i.test(url) ? await fetchLinkInfo(url) : null });
});
