"use client";

import { api } from "@/lib/client";
import { planOzetParcalari, type PlanGuncelleSonucu } from "@/lib/plan-oneri";
import { emitChanged, toast } from "./toast";

/** Yapılan her adımın geri alma kaydı, uygulanma sırasının tersiyle geri alınır. */
export async function hepsiniGeriAl(ids: string[], onDone?: () => void) {
  try {
    for (const id of [...ids].reverse()) await api("/api/geri", { body: { id } });
    toast("Geri alındı", "success");
  } catch (e) {
    toast((e as Error).message, "error");
  }
  emitChanged();
  onDone?.();
}

let suruyor = false;

/**
 * Tek planlama eylemi (Bugün, Görevler ve Takvim aynı yolu kullanır): kaymaları uygular, bekleyen blokları
 * yerleştirir, hedefleri dağıtır; "Planı güncelledim · Geri al" bildirimi gösterir. Sürerken gelen ikinci basış yok sayılır.
 */
export async function planiGuncelleIstemci(onDone?: () => void): Promise<PlanGuncelleSonucu | null> {
  if (suruyor) return null;
  suruyor = true;
  try {
    const r = await api<PlanGuncelleSonucu>("/api/plan-guncelle", { body: {} });
    const p = planOzetParcalari(r);
    if (r.mesgul) toast("Plan zaten güncelleniyor", "info");
    else if (!p.length) toast("Plan zaten güncel", "info");
    else
      toast(`Planı güncelledim: ${p.join(", ")}`, "success", {
        duration: 12_000,
        action: r.undoIds.length ? { label: "Geri al", onClick: () => hepsiniGeriAl(r.undoIds, onDone) } : undefined,
      });
    emitChanged();
    onDone?.();
    return r;
  } catch (e) {
    toast((e as Error).message, "error");
    return null;
  } finally {
    suruyor = false;
  }
}
