"use client";

import { Gauge } from "lucide-react";
import { useEffect } from "react";
import { fmtMinutes, useApi } from "@/lib/client";
import type { CapacityResult } from "@/lib/engine/capacity";
import { onChanged } from "./toast";
import TaskActions from "./TaskActions";

type Item = { taskId: string; title: string; minutes: number; energy: "derin" | "hafif"; postponed: number };
type Cap = {
  date: string;
  capacity: CapacityResult;
  candidates: Item[];
  calibration: { multiplier: number; samples: number } | null;
};

const TONE = {
  ok: { bar: "bg-emerald-500", text: "Gün rahat görünüyor" },
  dolu: { bar: "bg-amber-500", text: "Gün neredeyse dolu" },
  asiri: { bar: "bg-red-500", text: "Gün taşıyor" },
} as const;

/** Bugün (offset 0) ya da yarın (1) için kapasite: planlanan iş boş süreye ve derin iş sınırına sığıyor mu? */
export default function CapacityCard({ offset = 0 }: { offset?: 0 | 1 }) {
  const cap = useApi<Cap>(`/api/kapasite?offset=${offset}`);
  useEffect(() => onChanged(cap.reload));
  const c = cap.data?.capacity;
  if (!c) return null;
  const tone = TONE[c.level];
  const pct = c.freeMin > 0 ? Math.min(100, Math.round((c.adjustedMin / c.freeMin) * 100)) : c.adjustedMin > 0 ? 100 : 0;
  const day = offset === 0 ? "Bugün" : "Yarın";

  return (
    <section className="card space-y-2" aria-label={`${day} kapasite`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <Gauge size={18} className="text-brand-600" /> {day} kapasite
        </h2>
        <span className="muted text-xs">
          {fmtMinutes(c.adjustedMin)} plan / {fmtMinutes(c.freeMin)} boş
          {c.deepMin > 0 && ` · ${fmtMinutes(c.deepMin)} derin`}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${pct}%` }} />
      </div>
      {c.messages.length === 0 ? <p className="muted text-sm">{tone.text}.</p> : c.messages.map((m) => <p key={m} className="text-sm">{m}</p>)}
      {cap.data?.calibration && (
        <p className="muted text-xs">Tahminlerin genelde ×{cap.data.calibration.multiplier.toFixed(1)} sürüyor; planlar buna göre ayarlanıyor.</p>
      )}
      {cap.data && cap.data.candidates.length > 0 && (
        <div className="space-y-2 border-t border-theme pt-2">
          <p className="muted text-xs">Sığdırmak için en az öncelikli işlerden birini hafiflet:</p>
          {cap.data.candidates.map((i) => (
            <div key={i.taskId} className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 truncate text-sm">
                {i.title} <span className="muted text-xs">· {fmtMinutes(i.minutes)}{i.energy === "derin" ? " · derin" : ""}</span>
              </span>
              <TaskActions taskId={i.taskId} actions={offset === 0 ? ["ertele", "kucult", "yarina"] : ["ertele", "kucult"]} onDone={cap.reload} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
