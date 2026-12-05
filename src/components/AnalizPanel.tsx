"use client";

import { Fragment, useState, useEffect } from "react";
import { ACTUAL_BG, ColumnChart, GrowBar, HeatLegend, PLANNED_BG, heatColor, type Col } from "./charts";
import { EmptyChart } from "./Illustrations";
import { m } from "./motion";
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
    <section className="card text-center">
      <EmptyChart />
      <h2 className="mb-1 mt-2 font-semibold">Planlanan ve gerçekleşen</h2>
      <p className="muted mx-auto max-w-md text-sm">
        {answered === 0
          ? "Henüz veri yok. Takvimdeki görev bloklarına Bitti / Yarım / Yapmadım diye yanıt verdikçe burada günlük planlanan–gerçekleşen süreler, tahmin sapman ve enerji haritan oluşacak. Birkaç gün yeterli."
          : `${answered} yanıt var. Tahmin sapması ve ısı haritası için birkaç gün daha yanıt vermen yeterli.`}
      </p>
    </section>
  );
}

/** Planlanan (soluk) ve gerçekleşen (dolu) süreyi yan yana gösteren çubuklar; dokununca kesin süreler. */
function PlanBars({ rows, label }: { rows: { key: string; label: string; planned: number; actual: number }[]; label: string }) {
  const max = Math.max(60, ...rows.flatMap((r) => [r.planned, r.actual]));
  const cols: Col[] = rows.map((r) => ({
    key: r.key,
    label: r.label,
    bars: [
      { v: r.planned, bg: PLANNED_BG },
      { v: r.actual, bg: ACTUAL_BG },
    ],
    tip: (
      <>
        <b className="block">{r.label}</b>
        Planlanan: {fmtMinutes(r.planned)}
        <br />
        Gerçekleşen: {fmtMinutes(r.actual)}
      </>
    ),
  }));
  return <ColumnChart cols={cols} max={max} height={168} ariaLabel={label} yLabel={(v) => fmtMinutes(Math.round(v))} />;
}

function DeviationList({ title, rows }: { title: string; rows: Deviation[] }) {
  if (!rows.length) return null;
  const top = Math.max(1.5, ...rows.map((r) => r.ratio));
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.key} className="text-sm" title={`${r.label}: tahminin ×${r.ratio.toFixed(2)} katı sürdü (${r.n} örnek)`}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate">{r.label}</span>
              <span className="shrink-0 text-xs tabular-nums">
                ×{r.ratio.toFixed(2)} <span className="muted">({r.n})</span>
              </span>
            </div>
            <div className="relative mt-1">
              <GrowBar pct={(r.ratio / top) * 100} bg={r.ratio > 1.15 ? "#d97706" : r.ratio < 0.85 ? "#059669" : "var(--chart-a)"} />
              <span className="absolute inset-y-0 w-px bg-current opacity-60" style={{ left: `${(1 / top) * 100}%` }} aria-hidden />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function HeatGrid({ heat }: { heat: Heatmap }) {
  const [sel, setSel] = useState<string | null>(null);
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const used = hours.filter((h) => heat.cells.some((row) => row[h].minutes > 0));
  const defLo = heat.mode === "saat" ? 7 : 0;
  const defHi = heat.mode === "saat" ? 22 : 13;
  const lo = Math.min(defLo, used[0] ?? defLo);
  const hi = Math.max(defHi, used[used.length - 1] ?? defHi);
  const cols = hours.filter((h) => h >= lo && h <= hi);
  const maxMin = Math.max(30, ...heat.cells.flat().map((c) => c.minutes));
  const cell = sel ? sel.split(":").map(Number) : null;
  const sc = cell ? heat.cells[cell[0]][cell[1]] : null;
  // Telefonda eksenler döner: saatler satır, günler sütun (büyük hücre, 3 saatte bir etiket, yana taşma yok)
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const q = matchMedia("(max-width: 639px)");
    const on = () => setNarrow(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  const grid = { gridTemplateColumns: `1.75rem repeat(${narrow ? DAY_NAMES.length : cols.length}, minmax(0, 1fr))` };
  const hourLabel = (h: number) => (
    <span key={`s${h}`} className="muted text-center text-[11px] tabular-nums">
      {!narrow || (h - lo) % 3 === 0 ? h : ""}
    </span>
  );
  const cellButton = (r: number, h: number, ci: number) => {
    const n = DAY_NAMES[r];
    const c = heat.cells[r][h];
    const rate = c.minutes > 0 ? c.success / c.minutes : 0;
    const t = c.minutes > 0 ? Math.min(1, c.minutes / maxMin) * (0.4 + 0.6 * rate) : 0;
    const on = sel === `${r}:${h}`;
    return (
      <m.button
        type="button"
        key={`${r}:${h}`}
        onClick={() => setSel(on ? null : `${r}:${h}`)}
        aria-label={c.minutes > 0 ? `${n} ${h}: ${Math.round(c.minutes)} dk, başarı %${Math.round(rate * 100)}` : `${n} ${h}: veri yok`}
        className={`${narrow ? "h-7" : "aspect-[1/0.85] min-h-[18px]"} rounded-[6px] outline-none ring-offset-1 ${on ? "ring-2 ring-[var(--primary)]" : "focus-visible:ring-2 focus-visible:ring-[var(--primary)]"}`}
        style={{ background: c.minutes > 0 ? heatColor(Math.max(0.08, t)) : "color-mix(in srgb, currentColor 5%, transparent)" }}
        initial={{ opacity: 0, scale: 0.6 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.25, delay: Math.min((r + ci) * 0.012, 0.3) }}
      />
    );
  };
  return (
    <div>
      <div className="grid items-center gap-[3px]" style={grid} role="group" aria-label="Enerji ve odak ısı haritası">
        <span />
        {narrow
          ? DAY_NAMES.map((n) => (
              <span key={n} className="muted text-center text-[11px]">
                {n}
              </span>
            ))
          : cols.map(hourLabel)}
        {narrow
          ? cols.map((h, ci) => (
              <Fragment key={h}>
                {hourLabel(h)}
                {DAY_NAMES.map((_, r) => cellButton(r, h, ci))}
              </Fragment>
            ))
          : DAY_NAMES.map((n, r) => (
              <Fragment key={n}>
                <span className="muted text-[11px]">{n}</span>
                {cols.map((h, ci) => cellButton(r, h, ci))}
              </Fragment>
            ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs" role="status">
          {cell && sc ? (
            sc.minutes > 0 ? (
              <>
                <b>
                  {DAY_NAMES[cell[0]]} {heat.mode === "saat" ? `${cell[1]}:00` : `${cell[1]}. saat`}
                </b>
                : {Math.round(sc.minutes)} dk çalışıldı, başarı %{Math.round((sc.success / sc.minutes) * 100)}
              </>
            ) : (
              <>
                <b>
                  {DAY_NAMES[cell[0]]} {cell[1]}
                </b>
                : veri yok
              </>
            )
          ) : (
            <span className="muted">Ayrıntı için bir hücreye dokun.</span>
          )}
        </p>
        <HeatLegend />
      </div>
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
              <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: PLANNED_BG }} />
              Planlanan
            </span>
            <span>
              <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: ACTUAL_BG }} />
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
