/** Yeni bileşenlerin saat, açı ve gün bölümü hesapları (React'ten bağımsız). */

export type BlokTuru = "uyku" | "ders" | "vardiya" | "yol" | "derin" | "is" | "songun" | "ortak";

export const TUR_ADI: Record<BlokTuru, string> = {
  uyku: "Uyku",
  ders: "Ders",
  vardiya: "Vardiya",
  yol: "Yol",
  derin: "Derin iş",
  is: "İş",
  songun: "Son gün",
  ortak: "Ortak",
};

export const turRengi = (tur: BlokTuru) => `var(--au-tur-${tur})`;

const GUN_DK = 24 * 60;
const iki = (n: number) => String(n).padStart(2, "0");

export const saatMetni = (d: Date) => `${iki(d.getHours())}:${iki(d.getMinutes())}`;

export const gunBasi = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const gunEkle = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Gece yarısından beri geçen dakika (kadrandaki konum, saniyeler kesirli). */
export const gunDakikasi = (d: Date) => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;

/** 24 saatlik kadranda açı: 00:00 tepede (0°), saat yönünde. */
export const dakikaAcisi = (dakika: number) => (dakika / GUN_DK) * 360;

/** Bloğun verilen güne düşen kısmı (dakika). Güne hiç değmiyorsa null. */
export function gunParcasi(baslangic: Date, bitis: Date, gun: Date): { bas: number; son: number } | null {
  const ilk = gunBasi(gun);
  const ertesi = gunEkle(ilk, 1);
  if (!(bitis > baslangic) || bitis <= ilk || baslangic >= ertesi) return null;
  const bas = baslangic <= ilk ? 0 : gunDakikasi(baslangic);
  const son = bitis >= ertesi ? GUN_DK : gunDakikasi(bitis);
  return son > bas ? { bas, son } : null;
}

const yuvarla = (n: number) => Math.round(n * 1000) / 1000;

export function nokta(merkez: number, r: number, aci: number): [number, number] {
  const rad = ((aci - 90) * Math.PI) / 180;
  return [yuvarla(merkez + r * Math.cos(rad)), yuvarla(merkez + r * Math.sin(rad))];
}

/** SVG yay yolu. Tam tur tek yayla çizilemediği için en çok 359.9°. */
export function yayYolu(merkez: number, r: number, basAci: number, sonAci: number): string {
  const son = Math.min(sonAci, basAci + 359.9);
  const [x1, y1] = nokta(merkez, r, basAci);
  const [x2, y2] = nokta(merkez, r, son);
  return `M ${x1} ${y1} A ${r} ${r} 0 ${son - basAci > 180 ? 1 : 0} 1 ${x2} ${y2}`;
}

/** Geri sayım: "dd:ss". Yüz dakikayı aşınca dakika hanesi büyür; süre bittiyse 00:00. */
export function geriSayim(bitis: Date, simdi: Date): string {
  const sn = Math.max(0, Math.ceil((bitis.getTime() - simdi.getTime()) / 1000));
  return `${iki(Math.floor(sn / 60))}:${iki(sn % 60)}`;
}

export type GunBolumu = "sabah" | "ogleden" | "aksam";

export const BOLUM_ADI: Record<GunBolumu, string> = { sabah: "Sabah", ogleden: "Öğleden sonra", aksam: "Akşam" };

/** 12:00'ye kadar sabah, 17:00'ye kadar öğleden sonra, sonrası akşam. */
export function gunBolumu(d: Date): GunBolumu {
  const s = d.getHours();
  return s < 12 ? "sabah" : s < 17 ? "ogleden" : "aksam";
}

export type NehirSatiri<T> = { simdi: true } | { simdi: false; oge: T };

/**
 * Öğeleri gün bölümlerine ayırır ve "şimdi" çizgisini yerleştirir: henüz bitmemiş ilk öğenin üstüne;
 * o öğe sonraki bir bölümdeyse içinde bulunulan bölümün sonuna. Boş bölümler döndürülmez.
 */
export function nehirBolumleri<T extends { baslangic: Date; bitis: Date }>(ogeler: T[], simdi: Date) {
  const sira: GunBolumu[] = ["sabah", "ogleden", "aksam"];
  const bugun = gunBasi(simdi);
  // Dünden sarkan öğe günün başında sayılır
  const bolumu = (o: T): GunBolumu => (o.baslangic < bugun ? "sabah" : gunBolumu(o.baslangic));
  const sirali = [...ogeler].sort((a, b) => a.baslangic.getTime() - b.baslangic.getTime());
  const gruplar: Record<GunBolumu, NehirSatiri<T>[]> = { sabah: [], ogleden: [], aksam: [] };
  for (const oge of sirali) gruplar[bolumu(oge)].push({ simdi: false, oge });

  const hedef = sirali.find((o) => o.bitis > simdi);
  const suan = gunBolumu(simdi);
  if (hedef && sira.indexOf(bolumu(hedef)) <= sira.indexOf(suan)) {
    const g = gruplar[bolumu(hedef)];
    g.splice(g.findIndex((x) => !x.simdi && x.oge === hedef), 0, { simdi: true });
  } else {
    gruplar[suan].push({ simdi: true });
  }
  return sira.filter((b) => gruplar[b].length).map((b) => ({ bolum: b, satirlar: gruplar[b] }));
}

/** 24 saatlik enerji dizisinden yumuşak, kapalı bir SVG dalga yolu. */
export function dalgaYolu(enerji: number[], en: number, boy: number): string {
  if (enerji.length < 2) return "";
  const tavan = Math.max(...enerji, 0) || 1;
  const n = enerji.map((v, i) => [
    yuvarla((i / (enerji.length - 1)) * en),
    yuvarla(boy - (Math.max(0, v) / tavan) * (boy - 4)),
  ]);
  let yol = `M ${n[0][0]} ${n[0][1]}`;
  for (let i = 1; i < n.length; i++) {
    const orta = yuvarla((n[i - 1][0] + n[i][0]) / 2);
    yol += ` C ${orta} ${n[i - 1][1]} ${orta} ${n[i][1]} ${n[i][0]} ${n[i][1]}`;
  }
  return `${yol} L ${en} ${boy} L 0 ${boy} Z`;
}

/** Metni vurgulu ve düz parçalara böler; taşan ya da çakışan aralıklar toparlanır. */
export function vurguParcalari(metin: string, vurgular: { bas: number; son: number }[]) {
  const parcalar: { metin: string; vurgulu: boolean }[] = [];
  let konum = 0;
  for (const v of [...vurgular].sort((a, b) => a.bas - b.bas)) {
    const bas = Math.max(konum, v.bas);
    const son = Math.min(metin.length, v.son);
    if (son <= bas) continue;
    if (bas > konum) parcalar.push({ metin: metin.slice(konum, bas), vurgulu: false });
    parcalar.push({ metin: metin.slice(bas, son), vurgulu: true });
    konum = son;
  }
  if (konum < metin.length) parcalar.push({ metin: metin.slice(konum), vurgulu: false });
  return parcalar;
}

/** İlk oturumun haftası (Pazartesi başlar): gün gün toplam dakika ve haftaya sığmayan oturum sayısı. */
export function haftaDagilimi(oturumlar: { gun: Date; baslangic: Date; bitis: Date }[]) {
  if (!oturumlar.length) return { gunler: [] as { gun: Date; dakika: number }[], disarida: 0 };
  const ilk = gunBasi(new Date(Math.min(...oturumlar.map((o) => o.gun.getTime()))));
  const pazartesi = gunEkle(ilk, -((ilk.getDay() + 6) % 7));
  const gunler = Array.from({ length: 7 }, (_, i) => ({ gun: gunEkle(pazartesi, i), dakika: 0 }));
  let disarida = 0;
  for (const o of oturumlar) {
    const g = gunler.find((x) => x.gun.getTime() === gunBasi(o.gun).getTime());
    if (g) g.dakika += Math.max(0, Math.round((o.bitis.getTime() - o.baslangic.getTime()) / 60_000));
    else disarida++;
  }
  return { gunler, disarida };
}

/** Günlük hedefin yüzdesi (0–1 arası puandan); veri gelmeden "%0". */
export const hedefYuzdesi = (score: number | null | undefined) => `%${Math.round(Math.min(1, Math.max(0, score ?? 0)) * 100)}`;
