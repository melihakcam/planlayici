/** Son tarihli büyük işler (başvuru, sınav, ödev): hazırlık oturumlarını son tarihten geriye doğru yayar. Saf işlevler. */
import { earliestStart } from "./place.ts";
import { ceilStep, dateKey, MIN, STEP, type Slot } from "./window.ts";

export const SON_TARIH_TURLERI = ["basvuru", "sinav", "teslim"] as const;
export type SonTarihTuru = (typeof SON_TARIH_TURLERI)[number];
export const HAZIRLIK_VARSAYILAN_DK = 180;
const EN_KISA = 25;

export const turMu = (v: unknown): v is SonTarihTuru => SON_TARIH_TURLERI.includes(v as SonTarihTuru);

/**
 * Toplam süreyi oturumlara böler (dk, 5'in katı). Bölüm sayısı verilirse bölüm başına bir oturum
 * (25–120 dk arasında) hedeflenir. `tekrar` varsa toplamın beşte biri sona ayrılır.
 */
export function oturumSureleri(toplamDk: number, opts: { bolum?: number | null; parcaDk?: number | null; tekrar?: boolean } = {}) {
  const toplam = Math.max(5, Math.ceil(toplamDk / 5) * 5);
  const tekrarDk = opts.tekrar && toplam >= EN_KISA * 2 ? Math.min(90, Math.max(EN_KISA, Math.round(toplam / 25) * 5)) : 0;
  const kalan = toplam - tekrarDk;
  const hedef = opts.bolum && opts.bolum > 0 ? kalan / opts.bolum : (opts.parcaDk ?? 60);
  const boy = Math.min(120, Math.max(EN_KISA, Math.ceil(hedef / 5) * 5));
  const sureler: number[] = [];
  for (let left = kalan; left > 0; ) {
    let len = Math.min(boy, left);
    if (left - len > 0 && left - len < EN_KISA) len = left;
    sureler.push(len);
    left -= len;
  }
  return { sureler, tekrarDk };
}

export type GeriyeGirdi = {
  slots: Slot[];
  sureler: number[];
  tekrarDk?: number;
  /** YYYY-MM-DD */
  sonTarih: string;
  /** Takvimde duran çalışma blokları (mola kuralı) */
  blocks?: Slot[];
  bufferMs?: number;
  longBreakMs?: number;
  /** Güne konmuş görev süresi (ms) */
  yuk?: Map<string, number>;
  /** O günün üst sınırı (ms); null: sınırsız */
  sinir?: (gun: string) => number | null;
};
export type GeriyeOturum = { start: number; end: number; tekrar: boolean; payda: boolean };

/**
 * Oturumlar son günün bir gün öncesinde bitecek biçimde, en geç günden geriye doğru her güne birer tane
 * yerleştirilir; tur tamamlanınca baştan dönülür. Yetmezse güvenlik payı olan son gün kullanılır
 * (`payda`). Kalan dakika `eksikDk` olarak döner. Tekrar oturumu en son güne konur.
 */
export function geriyeDagit(g: GeriyeGirdi): { oturumlar: GeriyeOturum[]; eksikDk: number } {
  const blocks = [...(g.blocks ?? [])];
  const yuk = new Map(g.yuk ?? []);
  const bos = [...g.slots].sort((a, b) => a.start - b.start);
  const gunler = [...new Set(bos.map((s) => dateKey(new Date(s.start))))].filter((d) => d <= g.sonTarih).sort();
  const asil = gunler.filter((d) => d < g.sonTarih).reverse();
  const pay = gunler.filter((d) => d === g.sonTarih);
  const oturumlar: GeriyeOturum[] = [];

  const koy = (gun: string, dk: number, tekrar: boolean): boolean => {
    const len = dk * MIN;
    const max = g.sinir?.(gun) ?? null;
    if (max !== null && (yuk.get(gun) ?? 0) + len > max) return false;
    for (let i = 0; i < bos.length; i++) {
      const s = bos[i];
      if (dateKey(new Date(s.start)) !== gun) continue;
      const at = earliestStart(s, len, blocks, g.bufferMs ?? 0, g.longBreakMs ?? 0);
      if (at == null) continue;
      const end = at + len;
      oturumlar.push({ start: at, end, tekrar, payda: gun === g.sonTarih });
      blocks.push({ start: at, end });
      yuk.set(gun, (yuk.get(gun) ?? 0) + len);
      const parcalar: Slot[] = [];
      if (at - (g.bufferMs ?? 0) - s.start >= STEP) parcalar.push({ start: s.start, end: at - (g.bufferMs ?? 0) });
      const sonra = ceilStep(end + (g.bufferMs ?? 0));
      if (s.end - sonra >= STEP) parcalar.push({ start: sonra, end: s.end });
      bos.splice(i, 1, ...parcalar);
      return true;
    }
    return false;
  };

  let eksik = 0;
  let tekrarGunu: string | null = null;
  if (g.tekrarDk) {
    tekrarGunu = [...asil, ...pay].find((d) => koy(d, g.tekrarDk!, true)) ?? null;
    if (!tekrarGunu) eksik += g.tekrarDk;
  }
  // Çalışma oturumları tekrardan sonraki güne düşmez.
  const uygun = (d: string) => !tekrarGunu || d <= tekrarGunu;
  const sira = [...g.sureler];
  for (const grup of [asil.filter(uygun), pay.filter(uygun)]) {
    let ilerledi = true;
    while (sira.length && ilerledi) {
      ilerledi = false;
      // Tekrar günü ilk turda atlanır: önce önceki günler dolar.
      for (const gun of grup.length > 1 && tekrarGunu === grup[0] ? [...grup.slice(1), grup[0]] : grup) {
        if (sira.length && koy(gun, sira[0], false)) {
          sira.shift();
          ilerledi = true;
        }
      }
    }
  }
  eksik += sira.reduce((a, b) => a + b, 0);
  oturumlar.sort((a, b) => a.start - b.start);
  return { oturumlar, eksikDk: eksik };
}
