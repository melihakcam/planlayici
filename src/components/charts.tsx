"use client";

import { useEffect, useRef, useState } from "react";
import { m } from "./motion";

/** Grafiklerde ortak renkler (temadan) */
export const PLANNED_BG = "color-mix(in srgb, var(--chart-a) 38%, transparent)";
export const ACTUAL_BG = "linear-gradient(to top, var(--g2), var(--g3))";
export const BRAND_BG = "linear-gradient(to top, var(--g2), var(--g3))";

export type Bar = { v: number; bg: string };
export type Col = { key: string; label: string; bars: Bar[]; tip: React.ReactNode };

/**
 * Animasyonlu sütun grafiği. Çubuklar alttan büyür; üzerine gelince ya da dokununca kesin değerler balonda görünür.
 * mode "group": çubuklar yan yana (planlanan/gerçekleşen), "stack": üst üste.
 */
export function ColumnChart({
  cols,
  max,
  height = 160,
  mode = "group",
  yLabel,
  ariaLabel,
  labelEvery,
}: {
  cols: Col[];
  max: number;
  height?: number;
  mode?: "group" | "stack";
  yLabel?: (max: number) => string;
  ariaLabel: string;
  labelEvery?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const n = cols.length;
  const every = labelEvery ?? (n > 30 ? 14 : n > 14 ? 5 : n > 7 ? 2 : 1);

  // Dışarı dokununca balon kapanır
  useEffect(() => {
    if (active === null) return;
    const h = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setActive(null);
    };
    document.addEventListener("pointerdown", h);
    return () => document.removeEventListener("pointerdown", h);
  }, [active]);

  const top = (c: Col) => (mode === "stack" ? c.bars.reduce((a, b) => a + b.v, 0) : Math.max(0, ...c.bars.map((b) => b.v)));
  const ac = active != null ? cols[active] : null;

  return (
    <div ref={box} className="select-none" onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}>
      <div className="relative" style={{ height }} role="group" aria-label={ariaLabel}>
        {[0, 0.5, 1].map((g) => (
          <div key={g} className="absolute inset-x-0 border-t border-dashed border-theme" style={{ bottom: `${g * 100}%` }} />
        ))}
        {yLabel && <span className="muted absolute -top-4 left-0 text-[10px] tabular-nums">{yLabel(max)}</span>}
        <div className="absolute inset-0 flex items-end gap-[2px]">
          {cols.map((c, i) => (
            <div
              key={c.key}
              className="flex h-full min-w-0 flex-1 items-end justify-center outline-none"
              tabIndex={n <= 31 ? 0 : undefined}
              onPointerEnter={(e) => e.pointerType === "mouse" && setActive(i)}
              onClick={() => setActive((a) => (a === i ? null : i))}
              onFocus={() => setActive(i)}
              onBlur={() => setActive((a) => (a === i ? null : a))}
            >
              <div className={`flex h-full w-full max-w-7 items-end ${mode === "stack" ? "flex-col-reverse justify-start" : "gap-[2px]"}`}>
                {c.bars.map((b, bi) => (
                  <m.div
                    key={bi}
                    className={`w-full ${mode === "stack" ? (bi === c.bars.length - 1 ? "rounded-t-[4px]" : "") : "rounded-t-[4px]"} transition-opacity duration-150 ${active !== null && active !== i ? "opacity-40" : ""}`}
                    style={{ height: `${Math.min(100, (b.v / max) * 100)}%`, minHeight: b.v > 0 ? 3 : 0, background: b.bg, transformOrigin: "bottom" }}
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={{ duration: 0.45, ease: [0.2, 0.7, 0.2, 1], delay: Math.min(i, 30) * 0.015 }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
        {ac && active !== null && (
          <div
            className="chart-tip"
            style={{ left: `clamp(84px, ${((active + 0.5) / n) * 100}%, calc(100% - 84px))`, bottom: `calc(${Math.min(100, (top(ac) / max) * 100)}% + 8px)` }}
            role="status"
          >
            {ac.tip}
          </div>
        )}
      </div>
      <div className="muted mt-1 flex gap-[2px] text-[10px]">
        {cols.map((c, i) => (
          <span key={c.key} className="min-w-0 flex-1 truncate text-center">
            {(n - 1 - i) % every === 0 ? c.label : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Yatay oran çubuğu: soldan sağa dolar */
export function GrowBar({ pct, bg, className = "" }: { pct: number; bg: string; className?: string }) {
  return (
    <div className={`h-2 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08] ${className}`}>
      <m.div
        className="h-full rounded-full"
        style={{ background: bg, transformOrigin: "left" }}
        initial={{ width: 0 }}
        animate={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
        transition={{ duration: 0.6, ease: [0.2, 0.7, 0.2, 1] }}
      />
    </div>
  );
}

/** Yumuşak renk geçişi: 0 (boş) – 1 (yoğun). Tema renklerinden hesaplanır. */
export function heatColor(t: number) {
  const x = Math.max(0, Math.min(1, t));
  const hi = Math.round(x * 55);
  const mix = Math.round(14 + x * 86);
  return `color-mix(in oklab, color-mix(in oklab, var(--chart-a), var(--chart-b) ${hi}%) ${mix}%, var(--panel-2))`;
}

/** Isı haritası göstergesi: az → çok */
export function HeatLegend({ lowLabel = "az", highLabel = "çok" }: { lowLabel?: string; highLabel?: string }) {
  return (
    <div className="muted flex items-center gap-2 text-[11px]" aria-hidden>
      {lowLabel}
      <span className="flex gap-0.5">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <span key={t} className="h-3 w-5 rounded-[4px]" style={{ background: heatColor(t) }} />
        ))}
      </span>
      {highLabel}
    </div>
  );
}
