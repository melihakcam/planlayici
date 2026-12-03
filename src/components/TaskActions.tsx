"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { emitChanged, toast } from "./toast";

export type TaskActionKey = "ertele" | "yarina" | "kucult" | "yeniden" | "birak";

const LABEL: Record<TaskActionKey, string> = {
  ertele: "Ertele",
  yarina: "Yarına taşı",
  kucult: "Küçült",
  yeniden: "Yeniden planla",
  birak: "Bırak",
};

/** Bir işe tek dokunuşlu düzeltmeler. "Bırak" silmek olduğundan ikinci dokunuşla onaylanır. */
export default function TaskActions({
  taskId,
  actions,
  onDone,
}: {
  taskId: string;
  actions: TaskActionKey[];
  onDone?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const run = async (action: TaskActionKey) => {
    if (action === "birak" && !confirm) {
      setConfirm(true);
      return;
    }
    setBusy(true);
    try {
      const r = await api<{ message: string }>("/api/gorev-aksiyon", { body: { taskId, action } });
      toast(r.message, "success");
      emitChanged();
      onDone?.();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };

  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {actions.map((a) => (
        <button
          key={a}
          className={a === "birak" ? "btn-danger px-2.5 py-1 text-xs" : "btn-ghost px-2.5 py-1 text-xs"}
          disabled={busy}
          onClick={() => run(a)}
        >
          {a === "birak" && confirm ? "Emin misin? Sil" : LABEL[a]}
        </button>
      ))}
    </span>
  );
}
