/** Haftalık hedef oturumları: katkı hesabı ve elle taşıma izi. Saf işlevler. */

/** Haftalık hedeften kendiliğinden dağıtılan oturumların izi */
export const HEDEF_NOTU = "hedef";
/** Kullanıcının elle taşıdığı oturum; yeniden dağıtım buna dokunmaz */
export const ELLE_NOTU = "hedef (elle taşındı)";

export const oturumMu = (seriesId: string | null | undefined) => Boolean(seriesId?.startsWith("oturum:"));

/** Dağıtılmış bir oturumun saati değiştiyse yeni açıklaması; değilse null. */
export function elleTasimaNotu(
  cur: { series_id: string | null; description: string; start_ms: number; end_ms: number },
  next: { start_ms: number; end_ms: number },
): string | null {
  if (!oturumMu(cur.series_id) || cur.description !== HEDEF_NOTU) return null;
  return Number(cur.start_ms) !== next.start_ms || Number(cur.end_ms) !== next.end_ms ? ELLE_NOTU : null;
}

/**
 * Bir oturumun [from, to) haftasına katkısı (ms). Biten oturum yalnızca "Bitti / Yarım" yanıtıyla yapılmış sayılır;
 * yanıtsız ya da "Yapmadım" denen oturum açık kalır ve kalan günlere telafi edilir.
 */
export function oturumKatkisi(
  o: { start: number; end: number; outcome: string | null; actualMin: number | null },
  now: number,
  from: number,
  to: number,
): { done: number; planned: number } {
  const s = Math.max(o.start, from);
  const e = Math.min(o.end, to);
  const len = Math.max(0, e - s);
  if (o.outcome === "skipped") return { done: 0, planned: 0 };
  if (o.outcome === "done") return { done: len, planned: 0 };
  if (o.outcome === "partial") return { done: Math.min(len, Number(o.actualMin ?? 0) * 60_000), planned: 0 };
  // Yanıtsız: süren oturumun geçen kısmı yapılıyor sayılır, biten oturum sayılmaz.
  if (e <= now) return { done: 0, planned: 0 };
  return { done: Math.max(0, now - s), planned: Math.max(0, e - Math.max(s, now)) };
}
