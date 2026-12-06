"use client";

import { Check, CircleSlash, Clock3 } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/client";
import { emitChanged, toast } from "./toast";

export type OutcomeKey = "done" | "partial" | "skipped";
const LABEL: Record<OutcomeKey, string> = { done: "Bitti", partial: "Yarım kaldı", skipped: "Yapmadım" };

/** Biten bir görev bloğu için tek dokunuşlu sonuç: Bitti / Yarım / Yapmadım. Yarım'da kalan dakika sorulur (varsayılan yarısı). */
export default function BlockOutcome({ eventId, blockMin, outcome, oturum }: { eventId: string; blockMin: number; outcome?: OutcomeKey; oturum?: boolean }) {
  const [asking, setAsking] = useState(false);
  const [rest, setRest] = useState(Math.max(5, Math.round(blockMin / 2 / 5) * 5));
  const [busy, setBusy] = useState(false);

  if (outcome) {
    return <span className="chip bg-black/5 text-xs dark:bg-white/10">{LABEL[outcome]}</span>;
  }

  const send = async (o: OutcomeKey, remainingMin?: number) => {
    setBusy(true);
    try {
      await api("/api/blok", { body: { eventId, outcome: o, remainingMin } });
      if (oturum) toast(o === "done" ? "Güzel, kaydedildi" : "Tamam, açık kalan süre haftanın kalanına dağıtılabilir", "success");
      else toast(o === "done" ? "Güzel, kaydedildi" : o === "partial" ? "Kalan kısım göreve geri eklendi" : "Tamam, bu iş sonra yeniden planlanır", "success");
      emitChanged();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  if (asking) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2 text-xs">
        <label className="flex items-center gap-1">
          Kalan
          <input type="number" min={5} max={600} step={5} className="input w-20 py-1" value={rest} onChange={(e) => setRest(Number(e.target.value) || 5)} /> dk
        </label>
        <button className="btn-primary px-2.5 py-1 text-xs" disabled={busy} onClick={() => send("partial", rest)}>
          Kaydet
        </button>
        <button className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setAsking(false)}>
          Vazgeç
        </button>
      </span>
    );
  }

  return (
    <span className="inline-flex flex-wrap gap-1.5">
      <button className="btn-ghost px-2.5 py-1 text-xs" disabled={busy} onClick={() => send("done")}>
        <Check size={13} /> Bitti
      </button>
      <button className="btn-ghost px-2.5 py-1 text-xs" disabled={busy} onClick={() => setAsking(true)}>
        <Clock3 size={13} /> Yarım
      </button>
      <button className="btn-ghost px-2.5 py-1 text-xs" disabled={busy} onClick={() => send("skipped")}>
        <CircleSlash size={13} /> Yapmadım
      </button>
    </span>
  );
}
