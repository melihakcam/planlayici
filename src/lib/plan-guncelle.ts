import { me, run } from "./db";
import { syncNow } from "./events";
import { applyQueue } from "./kuyruk";
import { applyCatchUp, catchUpProposal, ProposalChanged } from "./scheduler";
import { distributeWeek } from "./sessions";
import { tekSeferlik } from "./tek-sefer";
import { applyShift, PlanChanged } from "./yarin";

export type PlanGuncelleSonuc = {
  kaydirilan: number;
  yenidenPlanlanan: number;
  eklenen: number;
  hedefOturum: number;
  sigmayan: number;
  /** Geri almak için kayıt numaraları (uygulanma sırasıyla) */
  undoIds: string[];
  /** Aynı kullanıcının önceki güncellemesi hâlâ sürüyordu; bu çağrı hiçbir şey yapmadı */
  mesgul?: boolean;
};

const g = globalThis as typeof globalThis & { __planGuncelleKilit?: ReturnType<typeof tekSeferlik> };
const kilit = (g.__planGuncelleKilit ??= tekSeferlik());

/**
 * Tek planlama eylemi, sırayla: kaymaları uygula (uyanma saatine kaydırma, kayan işlerin yeniden planı),
 * plana girmeyi bekleyen blokları yerleştir, haftalık hedef açığını dağıt. Her adımın geri alma kaydı tutulur.
 */
export async function planiGuncelle(now = Date.now()): Promise<PlanGuncelleSonuc> {
  // Çift basma: ikinci istek ilki bitmeden aynı blokları bir daha yazmasın
  const r = await kilit(me(), () => guncelle(now));
  return r.ok ? r.deger : { kaydirilan: 0, yenidenPlanlanan: 0, eklenen: 0, hedefOturum: 0, sigmayan: 0, undoIds: [], mesgul: true };
}

async function guncelle(now: number): Promise<PlanGuncelleSonuc> {
  const out: PlanGuncelleSonuc = { kaydirilan: 0, yenidenPlanlanan: 0, eklenen: 0, hedefOturum: 0, sigmayan: 0, undoIds: [] };
  await syncNow().catch(() => {});

  try {
    const r = await applyShift({ undo: true, now });
    out.kaydirilan = r.moved;
    if (r.undoId) out.undoIds.push(r.undoId);
  } catch (e) {
    if (!(e instanceof PlanChanged)) throw e;
  }

  const p = await catchUpProposal(0, true);
  out.sigmayan += p.unplanned.length;
  if (p.items.length && (p.drops.length || p.creates.length)) {
    try {
      const r = await applyCatchUp({ drops: p.drops, creates: p.creates }, { undo: true });
      out.yenidenPlanlanan = r.moved;
      if (r.undoId) out.undoIds.push(r.undoId);
    } catch (e) {
      if (!(e instanceof ProposalChanged)) throw e;
    }
  }

  const q = await applyQueue();
  out.eklenen = q.count;
  out.sigmayan += q.unplanned.length;
  if (q.undoId) out.undoIds.push(q.undoId);

  // Hedef oturumları yalnızca açık varsa yeniden dağıtılır: her basışta yerleri değişmesin, sayılan yalnızca yeni oturumlar
  if ((await distributeWeek({ dryRun: true })).gap > 0) out.hedefOturum = Math.max(0, (await distributeWeek()).gap);
  return out;
}

/** "Bunu taşıma": bu bloklar bir daha kendiliğinden yeniden planlanmaz. */
export async function blokTut(eventIds: string[], now = Date.now()) {
  for (const id of eventIds) {
    await run("INSERT INTO plan_hold (user_id, event_id, created_ms) VALUES (@me, ?, ?) ON CONFLICT (user_id, event_id) DO NOTHING", [id, now]);
  }
}
