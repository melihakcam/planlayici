"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import type { Task } from "@/lib/types";
import { emitChanged, toast } from "./toast";

/** Son tarihine yetişmeyen iş için iki seçenek: tahmini küçültmek ya da önceliği yükseltmek. */
export default function RiskSecenekleri({ task }: { task: Task }) {
  const [asking, setAsking] = useState(false);
  const [minutes, setMinutes] = useState(Math.max(5, task.duration_min));
  const [busy, setBusy] = useState(false);

  const patch = async (body: { duration_min?: number; priority?: number }, ok: string) => {
    setBusy(true);
    try {
      await api(`/api/tasks/${task.id}`, { method: "PATCH", body });
      toast(ok, "success");
      setAsking(false);
      emitChanged();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  if (asking) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2">
          Yeni süre
          <input type="number" min={5} step={5} className="input w-24" value={minutes} onChange={(e) => setMinutes(Number(e.target.value) || 5)} /> dk
        </label>
        <button className="btn-primary min-h-11" disabled={busy} onClick={() => patch({ duration_min: minutes }, "Süre güncellendi")}>
          Kaydet
        </button>
        <button className="btn-ghost min-h-11" onClick={() => setAsking(false)}>
          Vazgeç
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      <button className="btn-ghost min-h-11" disabled={busy} onClick={() => setAsking(true)}>
        Süreyi azalt
      </button>
      {task.priority > 1 && (
        <button className="btn-ghost min-h-11" disabled={busy} onClick={() => patch({ priority: task.priority - 1 }, "Öncelik yükseltildi")}>
          Önceliği yükselt
        </button>
      )}
    </div>
  );
}
