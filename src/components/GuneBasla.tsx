"use client";

import { Moon, Sunrise } from "lucide-react";
import { useEffect, useState } from "react";
import { api, fmtTime, useApi } from "@/lib/client";
import { emitChanged, onChanged, toast } from "./toast";

type Gun = { state: { date: string; startMs: number; endMs: number | null } | null; wakeHours: number; energy: "zinde" | "normal" | "yorgun" | null };
const ENERJILER = [["zinde", "Zinde"], ["normal", "Normal"], ["yorgun", "Yorgun"]] as const;

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Güne başla: düzensiz uyku için gün sabit mesai saatinde değil, uyanınca başlar. Basınca o günün planlama
 * penceresi o andan başlar (bitiş: planlanan bitiş ya da uyanıklık süresi). Basılmazsa ayarlardaki saatler geçerli.
 * `ust`: gün başlamadıysa başlatma kartı; başladıysa ve enerji soruluyorsa yalnızca o soru (günde bir kez).
 * `ayrinti`: başlamış günün bilgisi, bitiş saati ve enerji (değiştirmek için).
 */
export default function GuneBasla({ bolum = "ust" }: { bolum?: "ust" | "ayrinti" }) {
  const gun = useApi<Gun>("/api/gun");
  const [busy, setBusy] = useState(false);
  const [endTime, setEndTime] = useState("");
  useEffect(() => onChanged(gun.reload));

  const st = gun.data?.state;
  const end = st ? (st.endMs ?? st.startMs + (gun.data?.wakeHours ?? 16) * 3_600_000) : 0;

  const call = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try {
      const r = await api<{ shift?: { moved: number } | null }>("/api/gun", { body });
      toast(r.shift?.moved ? `${ok}. Plan uyanma saatine göre kaydırıldı, geri alabilirsin` : ok, "success");
      emitChanged();
      gun.reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  /** "HH:MM" → başlangıçtan sonraki ilk o saat */
  const endFrom = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    const d = new Date(st!.startMs);
    d.setHours(h, m, 0, 0);
    if (d.getTime() <= st!.startMs) d.setDate(d.getDate() + 1);
    return d.getTime();
  };

  if (!gun.data) return null;

  const enerji = (
    <div className="flex w-full flex-wrap items-center gap-2" role="group" aria-label="Bugün nasıl hissediyorsun?">
      <span className="muted text-sm">{gun.data.energy ? "Enerjin:" : "Bugün nasılsın?"}</span>
      {ENERJILER.map(([id, ad]) => (
        <button
          key={id}
          className={`min-h-11 ${gun.data!.energy === id ? "btn-primary" : "btn-ghost"}`}
          aria-pressed={gun.data!.energy === id}
          disabled={busy}
          onClick={() => call({ action: "energy", level: id }, id === "yorgun" ? "Bugün yük hafifletilecek: derin işler öğleden sonraya" : "Not edildi")}
        >
          {ad}
        </button>
      ))}
    </div>
  );

  if (bolum === "ust" && st) return gun.data.energy ? null : <section className="card">{enerji}</section>;
  if (bolum === "ayrinti" && !st) return null;

  if (!st) {
    return (
      <section className="card flex flex-wrap items-center gap-4 border-2 border-brand-500/40">
        <Sunrise className="shrink-0 text-brand-600" size={28} />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Günün nasıl başlıyor?</h2>
          <p className="muted text-sm">Uyandığında bas; bugünün planı sabit saatlere göre değil, bu andan itibaren yapılır.</p>
        </div>
        <button className="btn-primary min-h-12 px-6 text-base" disabled={busy} onClick={() => call({ action: "start" }, "Gün başladı. Plan bu andan itibaren yapılacak")}>
          <Sunrise size={18} /> Güne başla
        </button>
      </section>
    );
  }

  return (
    <section className="card flex flex-wrap items-center gap-3">
      <Sunrise className="shrink-0 text-brand-600" size={22} />
      <p className="min-w-[14rem] flex-1 text-sm">
        Gün <b>{fmtTime(new Date(st.startMs))}</b>&apos;de başladı · planlama{" "}
        <b>{fmtTime(new Date(end))}</b>&apos;e kadar {st.endMs ? "(senin belirlediğin bitiş)" : "(uyanıklık süresine göre)"}
      </p>
      <label className="flex items-center gap-2 text-sm">
        <span className="muted">Bitiş</span>
        <input
          type="time"
          className="input w-28 py-1.5"
          value={endTime || `${pad(new Date(end).getHours())}:${pad(new Date(end).getMinutes())}`}
          onChange={(e) => setEndTime(e.target.value)}
          onBlur={() => endTime && call({ action: "end", at: endFrom(endTime) }, "Planlanan bitiş güncellendi")}
          aria-label="Planlanan gün bitişi"
        />
      </label>
      <button className="btn-ghost" disabled={busy} onClick={() => call({ action: "end" }, "Gün bitti. Dinlen")}>
        <Moon size={16} /> Günü bitir
      </button>
      {enerji}
    </section>
  );
}
