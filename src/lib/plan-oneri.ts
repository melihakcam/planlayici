/**
 * Bugün ekranı ve takvim için ortak plan verisi: onay bekleyen öneri blokları, plan güncelleme özeti,
 * uyku/vardiya çakışması ve takvime sürüklenebilecek işler. Saf işlevler; tarayıcıda ve testte aynı çalışır.
 */

export type OneriBlok = { taskId: string; title: string; start: string; end: string; part?: string; reason?: string };
export type OneriKaynagi = "kuyruk" | "yeniplan" | "yarin";
export type Oneri = OneriBlok & { key: string; kaynak: OneriKaynagi };

export type OneriGirdisi = {
  /** /api/kuyruk: plana girmeyi bekleyen işlerin yerleşimi */
  kuyruk?: { planned: OneriBlok[] } | null;
  /** /api/yeniplan: kayan işlerin yeni yerleri */
  yeniplan?: { creates: OneriBlok[] } | null;
  /** /api/yarin: yarının planı (henüz kurulmadıysa) */
  yarin?: { plannedAt: string | null; existing: unknown[]; planned: OneriBlok[] } | null;
};

/**
 * Onay bekleyen tüm öneri blokları. Aynı iş aynı saate birden çok kaynaktan önerilirse bir kez gösterilir;
 * öncelik yeniden plan, sonra bekleyen yerleşim, sonra yarının planı.
 */
export function oneriListesi(g: OneriGirdisi): Oneri[] {
  const yarin = g.yarin && !g.yarin.plannedAt && g.yarin.existing.length === 0 ? g.yarin.planned : [];
  const kaynaklar: [OneriKaynagi, OneriBlok[]][] = [
    ["yeniplan", g.yeniplan?.creates ?? []],
    ["kuyruk", g.kuyruk?.planned ?? []],
    ["yarin", yarin],
  ];
  const gorulen = new Set<string>();
  const out: Oneri[] = [];
  for (const [kaynak, liste] of kaynaklar) {
    liste.forEach((b, i) => {
      const anahtar = `${b.taskId}:${Date.parse(b.start)}`;
      if (gorulen.has(anahtar)) return;
      gorulen.add(anahtar);
      out.push({ ...b, key: `${kaynak}:${i}`, kaynak });
    });
  }
  return out;
}

export type PlanGuncelleSonucu = {
  kaydirilan: number;
  yenidenPlanlanan: number;
  eklenen: number;
  hedefOturum: number;
  sigmayan: number;
  undoIds: string[];
  mesgul?: boolean;
};

/** "Planı güncelledim: …" bildiriminin parçaları; hiçbir şey değişmediyse boş. */
export function planOzetParcalari(r: PlanGuncelleSonucu): string[] {
  const p: string[] = [];
  if (r.kaydirilan) p.push(`${r.kaydirilan} blok kaydırıldı`);
  if (r.yenidenPlanlanan) p.push(`${r.yenidenPlanlanan} iş yeniden planlandı`);
  if (r.eklenen) p.push(`${r.eklenen} blok plana girdi`);
  if (r.hedefOturum) p.push(`hedefler için ${r.hedefOturum} oturum dağıtıldı`);
  if (r.sigmayan) p.push(`${r.sigmayan} iş sığmadı`);
  return p;
}

export type SabitBlok = { start: number; end: number; tur: string; baslik: string };

/**
 * [start, end) aralığı uyku ya da vardiyayla çakışıyor mu? Takvimde vardiya adıyla duran etkinlikler de sayılır
 * (taşınan bloğun kendisi hariç). Çakışan ilk blok döner.
 */
export function uykuVardiyaCakismasi(
  start: number,
  end: number,
  sabit: SabitBlok[],
  vardiyaEtkinlikleri: { id: string; start: number; end: number }[] = [],
  haric?: string,
): { tur: "uyku" | "vardiya"; baslik: string } | null {
  for (const s of sabit) {
    if ((s.tur === "uyku" || s.tur === "vardiya") && s.start < end && start < s.end) return { tur: s.tur, baslik: s.baslik };
  }
  for (const e of vardiyaEtkinlikleri) {
    if (e.id !== haric && e.start < end && start < e.end) return { tur: "vardiya", baslik: "Vardiya" };
  }
  return null;
}

/** Kullanıcının kendi planına giren iş: ona atanmış, "ikimiz" ya da atanmamış kendi işi (sunucudaki ASSIGNED_TO_ME). */
export function banaDusenIs(t: { assignee: string | null; user_id: string }, me: string | undefined): boolean {
  if (!me) return false;
  return t.assignee === me || t.assignee === "ikimiz" || (t.assignee == null && t.user_id === me);
}
