"use client";

import { Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api, fmtTime, useApi } from "@/lib/client";
import { emitChanged, onChanged, toast } from "./toast";

type Entry = { id: string; kind: string; label: string; createdMs: number; expiresMs: number };

/**
 * Otomatik modda yapılan değişiklikler (yeniden plan, yarının planı, uyanma saatine kaydırma) için tek dokunuşlu
 * "Geri al". Kayıtlar 24 saat saklanır; bildirimdeki bağlantı (?geri=) ilgili kaydı öne çıkarır.
 */
export default function UndoCard() {
  const list = useApi<{ items: Entry[] }>("/api/geri");
  const [busy, setBusy] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => onChanged(list.reload));
  useEffect(() => {
    setFocus(new URLSearchParams(window.location.search).get("geri"));
  }, []);

  const items = list.data?.items ?? [];
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => Number(b.id === focus) - Number(a.id === focus));

  const undo = async (e: Entry) => {
    setBusy(e.id);
    try {
      const r = await api<{ removed: number; restored: number; kept: number }>("/api/geri", { body: { id: e.id } });
      toast(r.kept ? `Geri alındı (${r.kept} blok başlandığı için yerinde kaldı)` : "Geri alındı", "success");
      emitChanged();
      list.reload();
    } catch (err) {
      toast((err as Error).message, "error");
      list.reload();
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-2 rounded-2xl border border-violet-300 bg-violet-50 p-4 dark:border-violet-500/40 dark:bg-violet-500/10" aria-label="Otomatik değişiklikler">
      {sorted.slice(0, 3).map((e) => (
        <div key={e.id} className={`flex flex-wrap items-center gap-3 ${e.id === focus ? "font-semibold" : ""}`}>
          <Undo2 size={18} className="shrink-0 text-violet-600" aria-hidden />
          <p className="min-w-0 flex-1 text-sm">
            {e.label} <span className="muted text-xs">· {fmtTime(new Date(e.createdMs))}</span>
          </p>
          <button className="btn-ghost min-h-11" onClick={() => undo(e)} disabled={busy !== null}>
            Geri al
          </button>
        </div>
      ))}
    </section>
  );
}
