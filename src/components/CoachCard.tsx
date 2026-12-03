"use client";

import { Lightbulb } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { useApi } from "@/lib/client";
import type { CoachSentence } from "@/lib/engine/analytics";
import { onChanged } from "./toast";
import TaskActions from "./TaskActions";

/** Kural tabanlı koç cümleleri. compact: Bugün'de en fazla 2 cümle, veri yoksa hiçbir şey göstermez. */
export default function CoachCard({ max = 6, compact = false }: { max?: number; compact?: boolean }) {
  const d = useApi<{ sentences: CoachSentence[]; answered: number }>(`/api/koc?max=${max}`);
  useEffect(() => onChanged(d.reload));
  if (!d.data) return null;
  const list = d.data.sentences;
  if (compact && list.length === 0) return null;
  return (
    <section className="card space-y-2.5" aria-label="Koç notları">
      <h2 className="flex items-center gap-2 font-semibold">
        <Lightbulb size={18} className="text-brand-600" /> Senin için notlar
      </h2>
      {list.length === 0 ? (
        <p className="muted text-sm">
          {d.data.answered === 0
            ? "Planlı bloklarına Bitti / Yarım / Yapmadım diye yanıt verdikçe burada sana özel notlar çıkacak: en verimli saatin, tahmin sapman, sık kayan işlerin. Birkaç günlük yanıt yeterli."
            : "Notlar için biraz daha veri gerekiyor. Birkaç gün daha yanıt verince en verimli saatin ve tahmin sapman burada görünecek."}
        </p>
      ) : (
        <ul className="space-y-2">
          {list.map((s) => (
            <li key={s.id} className="space-y-1.5 text-sm">
              <p>{s.text}</p>
              {s.action && <TaskActions taskId={s.action.taskId} actions={[s.action.action, "yeniden"]} onDone={d.reload} />}
              {!s.action && s.href && (
                <Link href={s.href} className="text-xs font-semibold text-brand-600 hover:underline">
                  Aç →
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
