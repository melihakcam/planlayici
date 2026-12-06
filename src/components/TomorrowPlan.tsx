"use client";

import { MoonStar } from "lucide-react";
import { useEffect, useState } from "react";
import { api, fmtMinutes, fmtTime, useApi } from "@/lib/client";
import { emitChanged, onChanged, toast } from "./toast";
import StepPlayer from "./rare/step-player";

type Plan = {
  date: string;
  mode: "oneri" | "otomatik";
  planned: { taskId: string; title: string; start: string; end: string; part?: string; reason?: string }[];
  unplanned: { taskId: string; title: string; minutesLeft: number; reason?: string; suggestedDate?: string }[];
  plannedMin: number;
  existing: { id: string; title: string; start: string; end: string }[];
  plannedAt: string | null;
};

/**
 * Yarının planı (akşamın zorunlu adımı): mevcut planlama motoruyla (sıralama, kapasite, ders ve iş saatleri) hesaplanır.
 * Öner modunda Onayla ile yazılır; Otomatik modda "Yarını şimdi kur" planı yazar ve geri alma görüntüsü saklar.
 */
export default function TomorrowPlan() {
  const plan = useApi<Plan>("/api/yarin");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  useEffect(() => onChanged(plan.reload));
  const p = plan.data;
  if (!p) return <div className="skeleton h-32" aria-busy="true" />;

  const apply = async () => {
    setBusy(true);
    try {
      const r = await api<{ planned: unknown[] }>("/api/yarin", {
        body: { onayla: true, creates: p.planned.map((b) => ({ taskId: b.taskId, start: b.start, end: b.end, part: b.part, reason: b.reason })) },
      });
      toast(p.mode === "otomatik" ? `Yarının planı kuruldu (${r.planned.length} blok). Bugün ekranından geri alabilirsin` : `${r.planned.length} blok yarına yerleştirildi`, "success");
      setStep(0);
      emitChanged();
      plan.reload();
    } catch (e) {
      toast((e as Error).message, "error");
      plan.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card lift space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <MoonStar size={18} className="text-violet-600" /> Yarının planı
        </h2>
        <span className="muted text-sm">
          {p.mode === "otomatik" ? "Otomatik mod" : "Önerip onayını bekler"}
          {p.plannedAt ? " · hazır" : ""}
        </span>
      </div>

      <StepPlayer steps={["Takvimde duranlar", "Yeni bloklar", "Onayla"]} value={step} onChange={setStep} />

      {step === 0 && p.existing.length === 0 && <p className="muted text-sm">Yarın için takvimde duran iş yok.</p>}
      {step === 0 && p.existing.length > 0 && (
        <div className="animate-rise space-y-1">
          <p className="muted text-xs">Yarın için takvimde duran işler</p>
          <ol className="space-y-1 text-sm">
            {p.existing.map((e) => (
              <li key={e.id} className="flex gap-3 rounded-xl bg-violet-500/5 px-3 py-1.5">
                <span className="w-28 shrink-0 tabular-nums">
                  {fmtTime(e.start)}–{fmtTime(e.end)}
                </span>
                <span className="font-medium">{e.title}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {step === 1 && (p.planned.length > 0 ? (
        <div className="animate-rise space-y-1">
          <p className="muted text-xs">
            Önerilen yeni bloklar · {fmtMinutes(p.plannedMin)}
          </p>
          <ol className="space-y-1 text-sm">
            {p.planned.map((b, i) => (
              <li key={i} className="flex gap-3 rounded-xl bg-violet-500/10 px-3 py-1.5">
                <span className="w-28 shrink-0 tabular-nums">
                  {fmtTime(b.start)}–{fmtTime(b.end)}
                </span>
                <span className="font-medium">
                  {b.title}
                  {b.part ? ` (${b.part})` : ""}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p className="muted text-sm">{p.existing.length ? "Yarın için eklenecek yeni blok yok." : "Yarın için yerleştirilecek iş bulunamadı; Görevler'den iş ekleyebilirsin."}</p>
      ))}

      {step === 2 && (
        <p className="animate-rise text-sm">
          {p.planned.length ? `${p.planned.length} yeni blok (${fmtMinutes(p.plannedMin)}) yarına yazılacak.` : "Onaylanacak yeni blok yok."}
        </p>
      )}

      {step > 0 && p.unplanned.length > 0 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          Sığmayan: {p.unplanned.map((u) => `${u.title} (${u.reason ?? `${fmtMinutes(u.minutesLeft)} eksik zaman`}${u.suggestedDate ? `, öneri: ${u.suggestedDate}` : ""})`).join(", ")}. Küçültebilir, ertelemeyi seçebilir ya da bırakabilirsin.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {step > 0 && (
          <button className="btn-ghost" onClick={() => setStep(step - 1)}>
            Geri
          </button>
        )}
        {step < 2 && (
          <button className="btn-ghost" onClick={() => setStep(step + 1)}>
            İleri
          </button>
        )}
        {p.planned.length > 0 && (
          <button className="btn hero-gradient flex-1 text-base text-white shadow-lg" onClick={apply} disabled={busy}>
            {busy ? "Yazılıyor…" : p.mode === "otomatik" ? "Yarını şimdi kur" : "Onayla ve yarına yerleştir"}
          </button>
        )}
      </div>
      <p className="muted text-xs">Planlar sabit iskelete (ders, iş) ve takvimdeki etkinliklere göre yapılır. Güne başla deyince bloklar gerçek uyanma saatine kaydırılır.</p>
    </section>
  );
}
