"use client";

import { CalendarClock } from "lucide-react";
import { useEffect, useState } from "react";
import { api, fmtMinutes, fmtTime, relDay, useApi, ymd } from "@/lib/client";
import { emitChanged, onChanged, toast } from "./toast";

type Proposal = {
  drops: string[];
  creates: { taskId: string; title: string; start: string; end: string; part?: string }[];
  items: { taskId: string; title: string; from: number[]; to: { start: string; end: string }[]; unplacedMin: number; reason?: string }[];
  moved: number;
};

/**
 * Gün kayınca yeniden plan ÖNERİSİ. Hiçbir şey kendiliğinden değişmez: Onayla'ya basınca uygulanır, Vazgeç'te
 * olduğu gibi kalır.
 */
export default function ReplanCard({ missed }: { missed: number }) {
  const prop = useApi<Proposal>(missed > 0 ? "/api/yeniplan" : null);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => onChanged(prop.reload));
  useEffect(() => {
    if (missed > 0) prop.reload();
  }, [missed]); // eslint-disable-line react-hooks/exhaustive-deps

  const p = prop.data;
  if (hidden || missed === 0 || !p || p.items.length === 0) return null;

  const when = (iso: string) => `${relDay(ymd(new Date(iso)))} ${fmtTime(iso)}`;
  const apply = async () => {
    setBusy(true);
    try {
      const r = await api<{ moved: number; planned: unknown[] }>("/api/yeniplan", { body: { onayla: true, drops: p.drops, creates: p.creates } });
      const left = p.items.filter((i) => i.unplacedMin > 0).length;
      toast(`${r.planned.length} blok yeni yerine konuldu${left ? `, ${left} iş sığmadı` : ""}`, "success");
      emitChanged();
    } catch (e) {
      // Öneri arada geçersiz olduysa (409) güncel öneri gösterilir; kullanıcı yeniden onaylar.
      toast((e as Error).message, "error");
      prop.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/40 dark:bg-amber-500/10">
      <div className="flex items-start gap-3">
        <CalendarClock className="mt-0.5 shrink-0 text-amber-600" />
        <p className="flex-1 text-sm">
          <b>Gün biraz kaydı.</b> {p.items.length} iş planlandığı gibi yapılmadı. Şöyle yeniden planlamayı öneriyorum; onaylarsan uygularım, onaylamazsan hiçbir şey değişmez.
        </p>
      </div>
      <ul className="space-y-1.5 text-sm">
        {p.items.map((i) => (
          <li key={i.taskId} className="rounded-xl bg-white/60 px-3 py-2 dark:bg-white/5">
            <p className="font-medium">{i.title}</p>
            <p className="muted text-xs">
              {i.from.map((f) => `${relDay(ymd(new Date(f)))} ${fmtTime(new Date(f))}`).join(", ")} →{" "}
              {i.to.length ? i.to.map((t) => when(t.start)).join(", ") : "boş yer bulunamadı"}
              {i.unplacedMin > 0 && i.to.length > 0 && ` · ${fmtMinutes(i.unplacedMin)} sığmadı`}
            </p>
            {i.reason && <p className="muted text-xs">Neden: {i.reason}</p>}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <button className="btn-primary" onClick={apply} disabled={busy}>
          Onayla
        </button>
        <button className="btn-ghost" onClick={() => setHidden(true)} disabled={busy}>
          Vazgeç
        </button>
      </div>
    </section>
  );
}
