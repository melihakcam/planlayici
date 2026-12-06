/**
 * Otomatik plan değişikliklerini geri alma (saf mantık). Her otomatik değişiklik, öncesini anlatan bir anlık görüntü
 * saklar; geri alma yalnızca bu görüntüde adı geçen blokları ve kayıtları etkiler, başka hiçbir etkinliğe dokunmaz.
 */
export const UNDO_TTL_MS = 24 * 3_600_000;

export type BlockSnap = {
  id: string;
  taskId: string;
  title: string;
  description: string;
  location: string;
  startMs: number;
  endMs: number;
  calendarId: string;
  colorId: string | null;
  reminderMin: number | null;
  /** Görevin event_id'si bu bloğu gösteriyordu; geri alınca yeni bloğa bağlanır */
  linked?: boolean;
};

export type UndoKind = "yenidenplan" | "yarin" | "kaydir" | "kuyruk" | "denge";

export type UndoSnapshot = {
  v: 1;
  kind: UndoKind;
  /** Kullanıcıya gösterilen kısa açıklama */
  label: string;
  /** Silinen blokların eski hâli (geri alınca aynı saatlerde yeniden oluşturulur) */
  dropped: BlockSnap[];
  /** Otomatik oluşturulan blokların id'leri (geri alınca silinir) */
  created: string[];
  /** Saati değişen bloklar (geri alınca eski saatine döner) */
  moved: { id: string; fromStartMs: number; fromEndMs: number; toStartMs: number; toEndMs: number }[];
  /** "Yapılmadı" kaydı otomatik eklenen blokların (eski) id'leri; geri alınca bu kayıtlar silinir */
  outcomes: string[];
  /** Erteleme sayacı otomatik artırılan görevler; geri alınca bir azalır */
  bumped: string[];
  /** Görevin gün işareti (planned/top); geri alınca eski değere döner (null = işaret yoktu) */
  days: { taskId: string; kind: "planned" | "top"; prev: string | null }[];
  /** Takvimden kopartılan (salt okunur takvimdeki) blokların görev bağlantısı */
  detached: { id: string; taskId: string }[];
  /** "Yarın planlandı" işareti */
  dailyPlan?: { date: string; prevPlannedAt: string | null };
};

export const emptySnapshot = (kind: UndoKind, label: string): UndoSnapshot => ({
  v: 1,
  kind,
  label,
  dropped: [],
  created: [],
  moved: [],
  outcomes: [],
  bumped: [],
  days: [],
  detached: [],
});

/** Anlık görüntü hiçbir şeyi değiştirmediyse saklamaya değmez (boş geri alma kaydı yazılmaz). */
export const snapshotChanged = (s: UndoSnapshot) =>
  s.created.length > 0 || s.dropped.length > 0 || s.detached.length > 0 || s.moved.length > 0 || s.outcomes.length > 0 || s.bumped.length > 0 || s.days.length > 0 || Boolean(s.dailyPlan);

export const isExpired = (expiresMs: number, now: number) => now >= expiresMs;

export type UndoOps = {
  ok: boolean;
  reason?: string;
  deleteIds: string[];
  /** Silinmesi gerekirdi ama yanıtlandığı (başlandığı/bittiği) için yerinde bırakılanlar */
  keptIds: string[];
  recreate: BlockSnap[];
  restoreMoves: UndoSnapshot["moved"];
  dropOutcomeEventIds: string[];
  unbump: string[];
  days: UndoSnapshot["days"];
  detached: UndoSnapshot["detached"];
  dailyPlan?: UndoSnapshot["dailyPlan"];
};

const none = (reason: string): UndoOps => ({
  ok: false,
  reason,
  deleteIds: [],
  keptIds: [],
  recreate: [],
  restoreMoves: [],
  dropOutcomeEventIds: [],
  unbump: [],
  days: [],
  detached: [],
});

/**
 * Geri alma işlemlerini hesaplar.
 * liveIds: şu an takvimde duran (silinmemiş) bu kullanıcıya ait blokların id'leri.
 * answeredIds: sonucu (bitti/yarım/yapmadım) kaydedilmiş blokların id'leri; bunlar silinmez ya da taşınmaz.
 */
export function undoOps(snap: UndoSnapshot, ctx: { liveIds: Set<string>; answeredIds: Set<string>; expiresMs: number; now: number; used: boolean }): UndoOps {
  if (ctx.used) return none("Bu değişiklik zaten geri alındı");
  if (isExpired(ctx.expiresMs, ctx.now)) return none("Geri alma süresi (24 saat) doldu");
  const deleteIds: string[] = [];
  const keptIds: string[] = [];
  for (const id of snap.created) {
    if (!ctx.liveIds.has(id)) continue;
    (ctx.answeredIds.has(id) ? keptIds : deleteIds).push(id);
  }
  return {
    ok: true,
    deleteIds,
    keptIds,
    recreate: snap.dropped,
    restoreMoves: snap.moved.filter((m) => ctx.liveIds.has(m.id) && !ctx.answeredIds.has(m.id)),
    dropOutcomeEventIds: snap.outcomes,
    unbump: snap.bumped,
    days: snap.days,
    detached: snap.detached,
    dailyPlan: snap.dailyPlan,
  };
}

const uniq = (xs: string[]) => [...new Set(xs)];

/**
 * Otomatik yeniden planın kısa açıklaması: "Rapor ve Kod yarına kaydı".
 * dayOffsets: yeni blokların bugüne göre kaç gün sonrasına konduğu (boşsa hiçbiri yerleşemedi).
 */
export function replanLabel(titles: string[], dayOffsets: number[]): string {
  const t = uniq(titles);
  const names = t.length <= 2 ? t.join(" ve ") : `${t.slice(0, 2).join(", ")} +${t.length - 2}`;
  if (!dayOffsets.length) return `${names} yeniden planlandı`;
  const min = Math.min(...dayOffsets);
  if (min >= 1) return Math.max(...dayOffsets) === 1 ? `${names} yarına kaydı` : `${names} sonraki günlere kaydı`;
  return `${names} yeniden planlandı`;
}
