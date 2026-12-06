import type { RiskSeviyesi } from "./RiskRozeti";

export type RiskGirdisi = {
  /** Son tarihi geçmiş yapılacak işler */
  gecikmis: number;
  /** Plana girmeyi bekleyen (onaylanmamış) bloklar */
  bekleyenBlok: number;
  /** Son tarihine yetişmeyen işler */
  yetismeyen: number;
  /** Kayan (yapılmadan geçen) ve yeniden planlanmayı bekleyen işler */
  kayan?: number;
  /** Plana girmeyi bekleyip boş yer bulamayan işler */
  sigmayan?: number;
  /** Bugünün kalan kapasite durumu */
  kapasite?: "ok" | "dolu" | "asiri";
  kapasiteMesaji?: string;
  /** Bugün kalan boş süre (dakika) */
  bosDakika: number;
  /** Örnek: "3 sa 20 dk" */
  bosMetin: string;
  /** İlk yetişmeyen işin özeti */
  yetismeyenOzet?: string;
};

/** Gecikmiş, onay bekleyen ve yetişmeyen işler ile kalan kapasite birlikte değerlendirilir. */
export function riskHesapla(g: RiskGirdisi): { seviye: RiskSeviyesi; metin: string } {
  const yetismez = g.yetismeyen > 0 || g.kapasite === "asiri" || g.gecikmis >= 5;
  if (yetismez) {
    const parcalar: string[] = [];
    if (g.yetismeyen > 0) parcalar.push(g.yetismeyenOzet ?? `${g.yetismeyen} iş son tarihine yetişmiyor`);
    if (g.gecikmis > 0) parcalar.push(`${g.gecikmis} gecikmiş iş`);
    if (g.kapasite === "asiri") parcalar.push(g.kapasiteMesaji ?? "Bugün kapasiteyi aşıyor");
    return { seviye: "yetismez", metin: parcalar.join(" · ") };
  }
  const kayan = g.kayan ?? 0;
  const sigmayan = g.sigmayan ?? 0;
  const sikisik = g.gecikmis > 0 || g.bekleyenBlok > 0 || kayan > 0 || sigmayan > 0 || g.kapasite === "dolu" || g.bosDakika < 30;
  if (sikisik) {
    const parcalar: string[] = [];
    if (g.gecikmis > 0) parcalar.push(`${g.gecikmis} gecikmiş iş`);
    if (g.bekleyenBlok > 0) parcalar.push(`${g.bekleyenBlok} blok plana girmeyi bekliyor`);
    if (kayan > 0) parcalar.push(`${kayan} iş kaydı`);
    if (sigmayan > 0) parcalar.push(`${sigmayan} iş plana sığmadı`);
    if (g.kapasite === "dolu") parcalar.push(g.kapasiteMesaji ?? "Bugün dolu");
    if (!parcalar.length) parcalar.push(`Kalan boş süre ${g.bosMetin}`);
    return { seviye: "sikisik", metin: parcalar.join(" · ") };
  }
  return { seviye: "rahat", metin: `${g.bosMetin} boş zamanın var` };
}

export type PlanBandiGirdisi = {
  gecikmis: number;
  kayan: number;
  kaydirma: number;
  bekleyenBlok: number;
  hedefAcigi: number;
  yetismeyen: number;
};

/** Plan bandı için tek cümlelik özet; yapılacak bir şey yoksa boş döner. */
export function planBandiOzeti(g: PlanBandiGirdisi): string {
  const p: string[] = [];
  if (g.gecikmis) p.push(`${g.gecikmis} gecikmiş iş`);
  if (g.kayan) p.push(`${g.kayan} iş kaydı`);
  if (g.kaydirma) p.push(`${g.kaydirma} blok uyanma saatine kaydırılacak`);
  if (g.bekleyenBlok) p.push(`${g.bekleyenBlok} blok bekliyor`);
  if (g.hedefAcigi) p.push(`hedefte ${g.hedefAcigi} oturum açık`);
  if (g.yetismeyen) p.push(`${g.yetismeyen} iş yetişmiyor`);
  if (!p.length) return "";
  const s = p.join(", ");
  return s.charAt(0).toLocaleUpperCase("tr-TR") + s.slice(1);
}

/** Plan bandı yalnızca bu işlerden biri varken görünür; yalnızca gecikmiş iş de plana girebilir. */
export const planBandiVar = (g: PlanBandiGirdisi) => planBandiOzeti(g) !== "";
