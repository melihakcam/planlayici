/**
 * Ekle sayfasında dokunarak düzeltilen etiketlerin gönderilecek veriye çevrilmesi. Düzeltme, metinden
 * anlaşılanın önüne geçer: etikette ne görünüyorsa o gönderilir.
 */

export type KisiSecimi = "benim" | "ortak";

/** Kişi etiketi: elle seçim > dışarıdan "Ortak" açılış > metinden anlaşılan ("ikimiz" ya da bir ad). */
export function kisiSonucu(secim: KisiSecimi | undefined, acilistaOrtak: boolean, anlasilan: string | null | undefined): { ortak: boolean; ad: string | null } {
  if (secim) return { ortak: secim === "ortak", ad: null };
  if (acilistaOrtak || anlasilan === "ikimiz") return { ortak: true, ad: null };
  return { ortak: false, ad: anlasilan ?? null };
}

export const kisiEtiketi = (k: { ortak: boolean; ad: string | null }) => (k.ortak ? "Ortak" : (k.ad ?? "Benim"));

/**
 * Liste etiketi bir liste kimliği (seçiciden) ya da metindeki #ad olabilir. Var olan listeyi bulur; yoksa
 * oluşturulacak adı döner. Kimlik hiçbir listeye uymuyorsa ad olarak kullanılmaz (kimlikle liste açılmasın).
 */
export function listeCozumle(listeler: { id: string; name: string }[], proje: string | null | undefined): { id: string } | { yeniAd: string } | null {
  if (!proje) return null;
  const byId = listeler.find((x) => x.id === proje);
  if (byId) return { id: byId.id };
  const tr = (s: string) => s.toLocaleLowerCase("tr");
  const byAd = listeler.find((x) => tr(x.name) === tr(proje));
  if (byAd) return { id: byAd.id };
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(proje)) return null;
  return { yeniAd: proje };
}
