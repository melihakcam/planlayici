"use client";

import { Check, Sun } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, fmtMinutes, useApi } from "@/lib/client";
import { dayCapacity } from "@/lib/engine/capacity";
import type { Suggestion, Task } from "@/lib/types";
import { emitChanged, onChanged, toast } from "./toast";
import TaskActions from "./TaskActions";
import StepPlayer from "./rare/step-player";

type Left = Task & { adjMin: number };
type PlanGet = {
  plannedAt: string | null;
  calibration: { multiplier: number } | null;
  blockedToday: { taskId: string; minutes: number; energy: "derin" | "hafif" }[];
  leftovers: Left[];
  suggestions: Suggestion[];
  freeMinutes: number;
  taskMinutesToday: number;
  dailyMax: number;
};

/**
 * 2 dakikalık sabah planı: dünden kalanlar → sıralı öneriler (kapasite çubuğuyla) → Onayla.
 * Onayla seçilen işleri bugüne ayırır, en önemli 3'ü işaretler ve boş saatlere bloklar.
 */
export default function MorningPlan() {
  const plan = useApi<PlanGet>("/api/plan");
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  useEffect(() => onChanged(plan.reload));

  const d = plan.data;
  // Varsayılan seçim: devredenler + bugün bloğu olanlar + kapasite dolana kadar en iyi öneriler
  useEffect(() => {
    if (!d || picked) return;
    const left = new Set(d.leftovers.map((t) => t.id));
    const sel = new Set<string>([...left, ...d.blockedToday.map((b) => b.taskId), ...d.suggestions.filter((s) => !left.has(s.task.id)).slice(0, 3).map((s) => s.task.id)]);
    setPicked(sel);
  }, [d, picked]);

  const cap = useMemo(() => {
    if (!d || !picked) return null;
    const blocked = new Map(d.blockedToday.map((b) => [b.taskId, b]));
    const tasks: { minutes: number; energy: "derin" | "hafif" }[] = d.blockedToday.map((b) => ({ minutes: b.minutes, energy: b.energy }));
    const all = [...d.leftovers.map((t) => ({ id: t.id, adj: t.adjMin, energy: t.energy })), ...d.suggestions.map((s) => ({ id: s.task.id, adj: s.adjMin ?? s.task.duration_min, energy: s.task.energy }))];
    const seen = new Set<string>();
    for (const t of all) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      if (picked.has(t.id) && !blocked.has(t.id)) tasks.push({ minutes: t.adj, energy: t.energy === "derin" ? "derin" : "hafif" });
    }
    let free = d.freeMinutes + d.taskMinutesToday;
    if (d.dailyMax > 0) free = Math.min(free, d.dailyMax);
    return dayCapacity(free, tasks, 1, 240);
  }, [d, picked]);

  if (!d || !picked || !cap) return null;

  const toggle = (id: string) => {
    const n = new Set(picked);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setPicked(n);
  };
  const left = new Set(d.leftovers.map((t) => t.id));
  const sugg = d.suggestions.filter((s) => !left.has(s.task.id));
  const order = [...d.leftovers.map((t) => t.id), ...sugg.map((s) => s.task.id)].filter((id) => picked.has(id));
  const pct = cap.freeMin > 0 ? Math.min(100, Math.round((cap.adjustedMin / cap.freeMin) * 100)) : cap.adjustedMin > 0 ? 100 : 0;
  const bar = cap.level === "asiri" ? "bg-red-500" : cap.level === "dolu" ? "bg-amber-500" : "bg-emerald-500";

  const steps = [...(d.leftovers.length > 0 ? ["Dünden kalanlar"] : []), "Bugün için öneriler", "Onayla"];
  // Adım adıyla tutulur: "Dünden kalanlar" kalkınca gösterge ileri atlamaz
  const at = Math.max(0, step ? steps.indexOf(step) : 0);
  const current = steps[at];

  const confirm = async () => {
    setBusy(true);
    try {
      // En önemli 3: seçilenler arasında önerilerde en üstte olanlar
      const rank = [...sugg.map((s) => s.task.id), ...d.leftovers.map((t) => t.id)].filter((id) => picked.has(id));
      const r = await api<{ planned: unknown[]; unplanned: { title: string; reason: string; suggestedDate?: string }[] }>("/api/plan", { body: { taskIds: order, topIds: rank.slice(0, 3) } });
      const why = r.unplanned.length ? ` · ${r.unplanned.slice(0, 2).map((u) => `${u.title}: ${u.reason}${u.suggestedDate ? `, öneri ${u.suggestedDate}` : ""}`).join("; ")}` : "";
      toast(`${r.planned.length} blok takvime yerleşti${r.unplanned.length ? `, ${r.unplanned.length} iş sığmadı${why}` : ""}`, "success");
      setPicked(null);
      setStep(null);
      emitChanged();
      plan.reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const row = (t: Task, reasons: string[], shrink: boolean, adj: number) => (
    <li key={t.id} className="rounded-xl border border-theme p-2.5">
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-1" checked={picked.has(t.id)} onChange={() => toggle(t.id)} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">
            {t.title}
            {t.energy === "derin" && <span className="chip ml-2 bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-200">derin</span>}
          </span>
          <span className="muted block text-xs">
            {fmtMinutes(adj)}
            {reasons.length > 0 && ` · ${reasons.slice(0, 3).join(" · ")}`}
          </span>
        </span>
      </label>
      {shrink && (
        <p className="mt-2 flex flex-wrap items-center gap-2 pl-7 text-xs">
          <span className="muted">{t.postponed} kez ertelendi. İstersen daha küçük bir parçaya böl ya da bırak:</span>
          <TaskActions taskId={t.id} actions={["kucult", "yeniden", "birak"]} onDone={plan.reload} />
        </p>
      )}
    </li>
  );

  return (
    <section className="card space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Sun size={20} className="text-brand-600" /> Sabah planı · 2 dk
        </h2>
        {d.plannedAt && (
          <span className="chip bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200">
            <Check size={12} /> Bugün planlandı
          </span>
        )}
      </div>

      <StepPlayer steps={steps} value={at} onChange={(i) => setStep(steps[i])} />

      <div className="space-y-1" aria-label="Kapasite">
        <div className="h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
          <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
        </div>
        <p className="muted text-xs">
          {fmtMinutes(cap.adjustedMin)} plan / {fmtMinutes(cap.freeMin)} boş
          {cap.deepMin > 0 && ` · ${fmtMinutes(cap.deepMin)} derin`}
          {d.calibration && ` · tahminlerin genelde ×${d.calibration.multiplier.toFixed(1)} sürüyor`}
        </p>
        {cap.messages.map((m) => (
          <p key={m} className="text-sm">{m}</p>
        ))}
      </div>

      {current === "Dünden kalanlar" && <ul className="animate-rise space-y-2">{d.leftovers.map((t) => row(t, [], t.postponed >= 3, t.adjMin))}</ul>}

      {current === "Bugün için öneriler" && (
        <div className="animate-rise space-y-2">
          {sugg.length === 0 && <p className="muted text-sm">Önerilecek iş yok.</p>}
          <ul className="space-y-2">{sugg.slice(0, 10).map((s) => row(s.task, s.reasons, Boolean(s.suggestShrink), s.adjMin ?? s.task.duration_min))}</ul>
        </div>
      )}

      {current === "Onayla" && (
        <div className="animate-rise space-y-1">
          <p className="muted text-xs">Takvime yerleşecek işler</p>
          {order.length === 0 && <p className="muted text-sm">Henüz iş seçmedin.</p>}
          <ol className="space-y-1 text-sm">
            {order.map((id) => (
              <li key={id} className="surface-2 rounded-xl px-3 py-2 font-medium">
                {(d.leftovers.find((t) => t.id === id) ?? sugg.find((s) => s.task.id === id)?.task)?.title}
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="flex gap-2">
        {at > 0 && (
          <button className="btn-ghost" onClick={() => setStep(steps[at - 1])}>
            Geri
          </button>
        )}
        {current === "Onayla" ? (
          <button className="btn-primary flex-1 text-base" onClick={confirm} disabled={busy || picked.size === 0}>
            <Check size={18} /> {busy ? "Yerleştiriliyor…" : `Onayla (${picked.size} iş)`}
          </button>
        ) : (
          <button className="btn-primary flex-1 text-base" onClick={() => setStep(steps[at + 1])}>
            İleri
          </button>
        )}
      </div>
    </section>
  );
}
