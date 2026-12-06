"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { emitChanged, toast } from "./toast";

export type Kuyruk = {
  planned: { taskId: string; title: string; start: string; end: string }[];
  unplanned: { taskId: string; title: string; reason: string; risk?: boolean; minutesLeft: number }[];
  /** Haftalık hedefte açık kalan oturum sayısı */
  goals: number;
};
export type Bosluk = { start: number; dakika: number; items: { id: string; title: string }[] } | null;

/** Şu anki kısa boşluğa sığacak işler. Bekleyen bloklar ve hedef açığı plan bandında. */
export default function PlanKuyrugu({ bosluk, onDone }: { bosluk?: Bosluk; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  if (!bosluk) return null;
  const koy = async (id: string, title: string) => {
    setBusy(true);
    try {
      await api("/api/bosluk", { body: { taskId: id } });
      toast(`"${title}" bu boşluğa kondu`, "success");
      emitChanged();
      onDone();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card space-y-2" aria-label="Boşluk önerisi">
      <p className="font-semibold">
        <span aria-hidden>🟡 </span>
        {bosluk.dakika} dk&apos;n var
      </p>
      <div className="flex flex-wrap gap-2">
        {bosluk.items.map((i) => (
          <button key={i.id} className="btn-ghost min-h-11" disabled={busy} onClick={() => koy(i.id, i.title)}>
            {i.title}
          </button>
        ))}
      </div>
    </section>
  );
}
