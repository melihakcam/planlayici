"use client";

import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { api, useApi } from "@/lib/client";
import type { TwinItem } from "@/lib/engine/twin";
import { toast } from "./toast";

type Twin = { items: TwinItem[]; lines: string[] };

/** "Seni nasıl tanıyorum": öğrenilen profilin özeti; her madde elle düzeltilebilir. */
export default function TwinCard() {
  const twin = useApi<Twin>("/api/twin");
  const [open, setOpen] = useState(false);
  if (!twin.data) return null;
  const { items, lines } = twin.data;

  const save = async (key: string, value: string | number | null) => {
    try {
      await api("/api/twin", { method: "PUT", body: { key, value } });
      twin.reload();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <section className="card space-y-3">
      <h2 className="font-semibold">Seni nasıl tanıyorum</h2>
      {lines.length ? (
        <ul className="space-y-1 text-sm">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : (
        <p className="muted text-sm">Henüz yeterli kayıt yok. Güne başla, odaklan ve blokları işaretle; zamanla öğrenirim.</p>
      )}
      <button className="btn-ghost" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? "Düzeltmeyi kapat" : "Düzelt"}
      </button>
      {open && (
        <div className="space-y-4">
          <p className="muted text-sm">Yazdığın değer öğrenilenin önüne geçer. Öğrenilene dönmek için yanındaki oka bas.</p>
          {(["Uyku", "Verim", "Süre", "Erteleme"] as const).map((g) => (
            <div key={g} className="space-y-2">
              <h3 className="text-sm font-semibold">{g}</h3>
              {items
                .filter((i) => i.group === g)
                .map((i) => (
                  <div key={`${i.key}:${i.value}`} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1">{i.label}</span>
                    <input
                      className={`input py-1.5 ${i.kind === "text" ? "w-full" : "w-28"}`}
                      type={i.kind}
                      step={i.step}
                      defaultValue={i.value}
                      aria-label={i.label}
                      onBlur={(e) => {
                        const v = e.target.value;
                        if (v !== i.value && v !== "") save(i.key, i.kind === "number" ? Number(v) : v);
                      }}
                    />
                    {i.suffix && <span className="muted text-sm">{i.suffix}</span>}
                    {i.manual && (
                      <button type="button" className="btn-ghost h-9 w-9 p-0" onClick={() => save(i.key, null)} aria-label={`${i.label}: öğrenilen değere dön`}>
                        <RotateCcw size={14} />
                      </button>
                    )}
                  </div>
                ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
