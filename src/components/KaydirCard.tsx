"use client";

import { Sunrise } from "lucide-react";
import { useEffect, useState } from "react";
import { api, fmtTime, relDay, useApi } from "@/lib/client";
import { emitChanged, onChanged, toast } from "./toast";

type Proposal = { moves: { id: string; title: string; fromStart: number; toStart: number; toEnd: number }[]; unfit: { id: string; title: string; reason: string; suggestedDate?: string }[] };

/**
 * Güne başla'dan sonra: akşam kurulan plan uyanma saatinden önce kalıyorsa kaydırma ÖNERİSİ (Öner modu).
 * Onaylanmadan hiçbir şey değişmez. Otomatik modda kaydırma Güne başla'ya basınca kendiliğinden yapılır.
 */
export default function KaydirCard() {
  const prop = useApi<Proposal>("/api/kaydir");
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => onChanged(prop.reload));
  const p = prop.data;
  if (hidden || !p || (p.moves.length === 0 && p.unfit.length === 0)) return null;

  const apply = async () => {
    setBusy(true);
    try {
      await api("/api/kaydir", { body: { onayla: true, moves: p.moves.map((m) => ({ id: m.id, toStart: m.toStart })) } });
      toast("Plan uyanma saatine göre kaydırıldı", "success");
      emitChanged();
    } catch (e) {
      toast((e as Error).message, "error");
      prop.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/40 dark:bg-amber-500/10">
      <div className="flex items-start gap-3">
        <Sunrise className="mt-0.5 shrink-0 text-amber-600" />
        <p className="flex-1 text-sm">
          <b>Dünkü plan uyanma saatinden önce kalıyor.</b> Sırayı koruyarak şöyle kaydırmayı öneriyorum; onaylamazsan hiçbir şey değişmez.
        </p>
      </div>
      <ul className="space-y-1.5 text-sm">
        {p.moves.map((m) => (
          <li key={m.id} className="rounded-xl bg-white/60 px-3 py-2 dark:bg-white/5">
            <p className="font-medium">{m.title}</p>
            <p className="muted text-xs">
              {fmtTime(new Date(m.fromStart))} → {fmtTime(new Date(m.toStart))}–{fmtTime(new Date(m.toEnd))}
            </p>
          </li>
        ))}
      </ul>
      {p.unfit.length > 0 && (
        <p className="muted text-xs">
          Sığmadı: {p.unfit.map((u) => `${u.title} (${u.reason}${u.suggestedDate ? `, öneri: ${relDay(u.suggestedDate)}` : ""})`).join(", ")}
        </p>
      )}
      <div className="flex gap-2">
        <button className="btn-primary" onClick={apply} disabled={busy || p.moves.length === 0}>
          Onayla
        </button>
        <button className="btn-ghost" onClick={() => setHidden(true)} disabled={busy}>
          Vazgeç
        </button>
      </div>
    </section>
  );
}
