"use client";

import { useState } from "react";
import { api, fmtTime, relDay, ymd } from "@/lib/client";
import { emitChanged, toast } from "./toast";

export type Kuyruk = {
  planned: { taskId: string; title: string; start: string; end: string }[];
  unplanned: { taskId: string; title: string; reason: string; risk?: boolean; minutesLeft: number }[];
  /** Haftalık hedefte açık kalan oturum sayısı */
  goals: number;
};
export type Bosluk = { start: number; dakika: number; items: { id: string; title: string }[] } | null;

/** Plana girmeyi bekleyen işler, hedef açığı ve şu anki kısa boşluk. */
export default function PlanKuyrugu({ kuyruk, bosluk, onDone }: { kuyruk?: Kuyruk; bosluk?: Bosluk; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok, "success");
      emitChanged();
      onDone();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const planned = kuyruk?.planned ?? [];
  const goals = kuyruk?.goals ?? 0;
  if (!planned.length && !goals && !bosluk) return null;

  return (
    <section className="card space-y-3" aria-label="Öneriler">
      {bosluk && (
        <div className="space-y-2">
          <p className="font-semibold">
            <span aria-hidden>🟡 </span>
            {bosluk.dakika} dk&apos;n var
          </p>
          <div className="flex flex-wrap gap-2">
            {bosluk.items.map((i) => (
              <button key={i.id} className="btn-ghost min-h-11" disabled={busy} onClick={() => run(() => api("/api/bosluk", { body: { taskId: i.id } }), `"${i.title}" bu boşluğa kondu`)}>
                {i.title}
              </button>
            ))}
          </div>
        </div>
      )}
      {planned.length > 0 && (
        <div className="space-y-1">
          <p className="font-semibold">Plana girmeyi bekleyen {planned.length} blok</p>
          {planned.slice(0, 4).map((p) => (
            <p key={`${p.taskId}:${p.start}`} className="text-sm">
              {p.title} <span className="muted">· {relDay(ymd(new Date(p.start)))} {fmtTime(p.start)}–{fmtTime(p.end)}</span>
            </p>
          ))}
          {planned.length > 4 && <p className="muted text-xs">+{planned.length - 4} blok daha</p>}
          <button className="btn-primary" disabled={busy} onClick={() => run(() => api("/api/kuyruk", { body: {} }), "Plana eklendi; geri alabilirsin")}>
            Plana ekle
          </button>
        </div>
      )}
      {goals > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">Haftalık proje hedefinde {goals} oturumluk açık var.</p>
          <button className="btn-ghost min-h-11" disabled={busy} onClick={() => run(() => api("/api/kuyruk", { body: { hedef: true } }), "Kalan günlere dağıtıldı")}>
            Kalan günlere dağıt
          </button>
        </div>
      )}
    </section>
  );
}
