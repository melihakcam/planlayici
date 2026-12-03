"use client";

import { AlertTriangle, Users } from "lucide-react";
import Link from "next/link";
import { useApi } from "@/lib/client";
import TaskActions from "./TaskActions";

type Summary = {
  behind: { id: string; name: string; doneH: number; goalH: number; plannedH: number }[];
  slipping: { id: string; title: string; postponed: number }[];
  shared: { id: string; name: string; done: number; open: number; recent: string[] }[];
};

/** Haftalık özet: hedefin gerisinde kalan projeler, sürekli kayan işler, ortak işler. */
export default function HaftaOzet({ offset }: { offset: number }) {
  const s = useApi<Summary>(`/api/haftalik-ozet?offset=${offset}`);
  const d = s.data;
  if (!d) return null;
  return (
    <>
      {(d.behind.length > 0 || d.slipping.length > 0) && (
        <section className="card space-y-3">
          <h2 className="flex items-center gap-2 font-semibold">
            <AlertTriangle size={18} className="text-amber-600" /> Dikkat isteyenler
          </h2>
          {d.behind.length > 0 && (
            <ul className="space-y-1 text-sm">
              {d.behind.map((b) => (
                <li key={b.id}>
                  <Link href="/projeler" className="font-medium hover:underline">
                    {b.name}
                  </Link>
                  <span className="muted">
                    {" "}
                    · {b.doneH} sa yapıldı{b.plannedH > 0 && `, ${b.plannedH} sa planlı`}, hedef {b.goalH} sa
                  </span>
                </li>
              ))}
            </ul>
          )}
          {d.slipping.length > 0 && (
            <div className="space-y-2">
              <p className="muted text-xs">Birkaç kez kayan işler: küçültmek ya da bırakmak iyi gelebilir.</p>
              {d.slipping.map((t) => (
                <div key={t.id} className="space-y-1">
                  <p className="text-sm">
                    {t.title} <span className="muted text-xs">· {t.postponed} kez kaydı</span>
                  </p>
                  {offset === 0 && <TaskActions taskId={t.id} actions={["kucult", "yeniden", "birak"]} onDone={s.reload} />}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
      {d.shared.length > 0 && (
        <section className="card space-y-2">
          <h2 className="flex items-center gap-2 font-semibold">
            <Users size={18} className="text-brand-600" /> Ortak işler
          </h2>
          <p className="muted text-xs">Yalnızca ortak projelerdeki işler; kişisel işler burada görünmez.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {d.shared.map((u) => (
              <div key={u.id} className="rounded-xl border border-theme p-3 text-sm">
                <p className="font-medium">{u.name}</p>
                <p className="muted text-xs">
                  {u.done} bitti · {u.open} açık
                </p>
                {u.recent.map((r) => (
                  <p key={r} className="truncate">
                    ✓ {r}
                  </p>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
