"use client";

import { Repeat2 } from "lucide-react";
import { useEffect } from "react";
import { useApi } from "@/lib/client";
import type { Task } from "@/lib/types";
import { onChanged } from "./toast";
import TaskActions from "./TaskActions";

/** 3 ve daha çok ertelenen işler: küçült, yeniden planla ya da bırak. Suçlayıcı değil, seçenek sunan bir dil. */
export default function PostponedCard() {
  const tasks = useApi<Task[]>("/api/tasks");
  useEffect(() => onChanged(tasks.reload));
  const list = (tasks.data ?? []).filter((t) => t.status === "todo" && !t.parent_id && (t.postponed ?? 0) >= 3).slice(0, 4);
  if (!list.length) return null;
  return (
    <section className="card space-y-3">
      <h2 className="flex items-center gap-2 font-semibold">
        <Repeat2 size={18} className="text-brand-600" /> Bir türlü sıra gelmeyenler
      </h2>
      <p className="muted text-xs">Bu işler birkaç kez kaydı. Belki daha küçük bir parçayla başlamak ya da bırakmak daha iyi olur.</p>
      <ul className="space-y-2.5">
        {list.map((t) => (
          <li key={t.id} className="space-y-1.5">
            <p className="text-sm font-medium">
              {t.title} <span className="muted text-xs">· {t.postponed} kez kaydı</span>
            </p>
            <TaskActions taskId={t.id} actions={["kucult", "yeniden", "birak"]} onDone={tasks.reload} />
          </li>
        ))}
      </ul>
    </section>
  );
}
