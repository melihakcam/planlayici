"use client";

import { useState } from "react";
import { fmtDate, fmtMinutes, useApi } from "@/lib/client";
import type { DayTotals, Deviation, Heatmap } from "@/lib/engine/analytics";

type Analysis = {
  days: DayTotals[];
  weeks: (DayTotals & { weekStart: string })[];
  totals: { planned: number; actual: number; done: number; partial: number; skipped: number; rate: number | null; answered: number };
  byProject: Deviation[];
  byArea: Deviation[];
  heat: Heatmap;
};

const DAY_NAMES = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

function Empty({ answered }: { answered: number }) {
  return (
    <section className="card">
      <h2 className="mb-1 font-semibold">Planlanan ve gerçekleşen</h2>
      <p className="muted text-sm">
        {answered === 0
          ? "Henüz veri yok. Takvimdeki görev bloklarına Bitti / Yarım / Yapmadım diye yanıt verdikçe burada günlük planlanan–gerçekleşen süreler, tahmin sapman ve enerji haritan oluşacak. Birkaç gün yeterli."
          : `${answered} yanıt var. Tahmin sapması ve ısı haritası için birkaç gün daha yanıt vermen yeterli.`}
      </p>
    </section>
  );
}

/** Planlanan (açık) ve gerçekleşen (dolu) süreyi yan yana gösteren SVG çubuklar. */
function PlanBars({ rows, label }: { rows: { key: string; label: string; planned: number; actual: number }[]; label: string }) {
  const max = Math.max(60, ...rows.flatMap((r) => [r.planned, r.actual]));
  const W = Math.max(rows.length * 22, 200);
  const Hh = 120;
  const step = W / rows.length;
  const every = rows.length > 30 ? 14 : rows.length > 14 ? 5 : rows.length > 7 ? 2 : 1;
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${Hh + 16}`} className="h-44 w-full min-w-[260px]" role="img" aria-label={label}>
        {[0.5, 1].map((g) => (
          <line key={g} x1={0} x2={W} y1={Hh - g * Hh} y2={Hh - g * Hh} stroke="currentColor" strokeOpacity={0.12} strokeDasharray="3 3" />
        ))}
        {rows.map((r, i) => {
          const x = i * step + step * 0.12;
          const bw = (step * 0.76) / 2;
          const ph = (r.planned / max) * Hh;
          const ah = (r.actual / max) * Hh;
          return (
            <g key={r.key}>
              <title>{`${r.label}: planlanan ${fmtMinutes(r.planned)}, gerçekleşen ${fmtMinutes(r.actual)}`}</title>
              <rect x={x} y={Hh - ph} width={bw} height={ph} rx={2} fill="#7c3aed" fillOpacity={0.3} />
              <rect x={x + bw} y={Hh - ah} width={bw} height={ah} rx={2} fill="#db2777" />
              {(rows.length - 1 - i) % every === 0 && (
                <text x={x + bw} y={Hh + 12} textAnchor="middle" fontSize={8} fill="currentColor" fillOpacity={0.6}>
                  {r.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function DeviationList({ title, rows }: { title: string; rows: Deviation[] }) {
  if (!rows.length) return null;
  const top = Math.max(1.5, ...rows.map((r) => r.ratio));
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2 text-sm">
            <span className="w-32 shrink-0 truncate">{r.label}</span>
            <svg viewBox="0 0 100 8" className="h-2 flex-1" preserveAspectRatio="none" aria-hidden>
              <rect width={100} height={8} rx={4} fill="currentColor" fillOpacity={0.08} />
              <rect width={(r.ratio / top) * 100} height={8} rx={4} fill={r.ratio > 1.15 ? "#d97706" : r.ratio < 0.85 ? "#059669" : "#7c3aed"} />
              <line x1={(1 / top) * 100} x2={(1 / top) * 100} y1={0} y2={8} stroke="currentColor" strokeOpacity={0.6} />
            </svg>
            <span className="w-24 shrink-0 text-right text-xs tabular-nums">
              ×{r.ratio.toFixed(2)} <span className="muted">({r.n})</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function HeatGrid({ heat }: { heat: Heatmap }) {
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const used = hours.filter((h) => heat.cells.some((row) => row[h].minutes > 0));
  const defLo = heat.mode === "saat" ? 7 : 0;
  const defHi = heat.mode === "saat" ? 22 : 13;
  const lo = Math.min(defLo, used[0] ?? defLo);
  const hi = Math.max(defHi, used[used.length - 1] ?? defHi);
  const cols = hours.filter((h) => h >= lo && h <= hi);
  const maxMin = Math.max(30, ...heat.cells.flat().map((c) => c.minutes));
  const cw = 24;
  const ch = 22;
  const left = 28;
  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${left + cols.length * cw} ${7 * ch + 16}`}
        className="w-full"
        style={{ minWidth: cols.length * 18 + left }}
        role="img"
        aria-label="Enerji ve odak ısı haritası"
      >
        {cols.map((h, ci) => (
          <text key={h} x={left + ci * cw + cw / 2} y={10} textAnchor="middle" fontSize={8} fill="currentColor" fillOpacity={0.6}>
            {h}
          </text>
        ))}
        {DAY_NAMES.map((n, r) => (
          <g key={n}>
            <text x={0} y={16 + r * ch + ch / 2 + 3} fontSize={9} fill="currentColor" fillOpacity={0.7}>
              {n}
            </text>
            {cols.map((h, ci) => {
              const c = heat.cells[r][h];
              const rate = c.minutes > 0 ? c.success / c.minutes : 0;
              return (
                <rect
                  key={h}
                  x={left + ci * cw + 1}
                  y={16 + r * ch + 1}
                  width={cw - 2}
                  height={ch - 2}
                  rx={4}
                  fill={c.minutes > 0 ? "#7c3aed" : "currentColor"}
                  fillOpacity={c.minutes > 0 ? 0.12 + 0.88 * Math.min(1, c.minutes / maxMin) * (0.4 + 0.6 * rate) : 0.05}
                >
                  <title>
                    {c.minutes > 0
                      ? `${n} ${heat.mode === "saat" ? `${h}:00` : `${h}. saat`}: ${Math.round(c.minutes)} dk, başarı %${Math.round(rate * 100)}`
                      : `${n} ${h}: veri yok`}
                  </title>
                </rect>
              );
            })}
          </g>
        ))}
      </svg>
    </div>
  );
}

/** İstatistik sayfasına eklenen analiz bölümleri: planlanan/gerçekleşen, tahmin sapması, enerji-odak ısı haritası. */
export default function AnalizPanel({ days }: { days: number }) {
  const [mode, setMode] = useState<"saat" | "gun">("saat");
  const a = useApi<Analysis>(`/api/analiz?days=${days}&mode=${mode}`);
  const d = a.data;
  if (!d) return <div className="skeleton h-40" aria-busy="true" />;
  if (d.totals.answered < 3 && d.heat.totalMin === 0) return <Empty answered={d.totals.answered} />;
  const weekly = d.weeks.length > 1;
  const rows = weekly
    ? d.weeks.map((w) => ({ key: w.weekStart, label: fmtDate(w.weekStart, { day: "numeric", month: "short" }), planned: w.planned, actual: w.actual }))
    : d.days.map((x) => ({ key: x.date, label: fmtDate(x.date, { day: "numeric" }), planned: x.planned, actual: x.actual }));
  const dev = d.totals.planned > 0 ? d.totals.actual / d.totals.planned : null;
  return (
    <>
      <section className="card space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Planlanan ve gerçekleşen · {weekly ? "haftalık" : "günlük"}</h2>
          <span className="muted flex items-center gap-3 text-xs">
            <span>
              <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-brand-600/40" />
              Planlanan
            </span>
            <span>
              <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-pink-600" />
              Gerçekleşen
            </span>
          </span>
        </div>
        <PlanBars rows={rows} label="Planlanan ve gerçekleşen süre" />
        <p className="text-sm">
          {fmtMinutes(d.totals.planned)} planlandı, {fmtMinutes(d.totals.actual)} yapıldı
          {dev != null && ` (×${dev.toFixed(2)})`}
          {d.totals.rate != null && ` · blokların %${Math.round(d.totals.rate * 100)}’i bitti`}
          <span className="muted">
            {" "}
            · {d.totals.done} bitti, {d.totals.partial} yarım, {d.totals.skipped} yapılmadı
          </span>
        </p>
      </section>

      {(d.byArea.length > 0 || d.byProject.length > 0) && (
        <section className="card space-y-4">
          <h2 className="font-semibold">Tahmin sapması</h2>
          <p className="muted text-xs">Biten bloklarda gerçek süre / tahmin. 1’in üstü: işler tahminden uzun sürüyor. Parantez: örnek sayısı.</p>
          <div className="grid gap-6 md:grid-cols-2">
            <DeviationList title="Alana göre" rows={d.byArea} />
            <DeviationList title="Projeye göre" rows={d.byProject} />
          </div>
        </section>
      )}

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Enerji ve odak haritası</h2>
          <div className="flex gap-1 rounded-xl bg-black/5 p-1 dark:bg-white/5">
            {(
              [
                ["saat", "Saat"],
                ["gun", "Güne başladıktan sonra"],
              ] as const
            ).map(([k, l]) => (
              <button key={k} onClick={() => setMode(k)} className={`rounded-lg px-3 py-1 text-xs font-medium ${mode === k ? "panel shadow-sm" : "muted"}`}>
                {l}
              </button>
            ))}
          </div>
        </div>
        {d.heat.totalMin === 0 ? (
          <p className="muted text-sm">Bu aralıkta çalışılmış blok yok. Koyu hücre: çok ve başarıyla çalıştığın saat.</p>
        ) : (
          <>
            <HeatGrid heat={d.heat} />
            <p className="muted text-xs">
              {mode === "saat" ? "Sütunlar duvar saati." : "Sütunlar “Güne başla”dan sonraki saat (0 = güne başladığın saat); düzensiz uykuda daha doğru."} Koyu hücre: çok ve
              başarıyla çalışılmış.
            </p>
          </>
        )}
      </section>
    </>
  );
}
