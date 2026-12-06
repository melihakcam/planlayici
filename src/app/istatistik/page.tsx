"use client";

import { Flame } from "lucide-react";
import { useState } from "react";
import AnalizPanel from "@/components/AnalizPanel";
import CoachCard from "@/components/CoachCard";
import TwinCard from "@/components/TwinCard";
import { fmtDate, fmtMinutes, useApi } from "@/lib/client";
import { BRAND_BG, ColumnChart, GrowBar, type Col } from "@/components/charts";
import { CountUp } from "@/components/motion";

type Day = { date: string; tasks: number; focus: number; eventHours: number; habits: number; habitsPlanned: number };
type Stats = {
  days: Day[];
  habits: { id: string; name: string; icon: string; color: string; streak: number; rate: number }[];
  totals: { tasks: number; focus: number; eventHours: number; open: number; overdue: number };
};

const RANGES = [7, 14, 30, 90];

export default function StatsPage() {
  const [days, setDays] = useState(14);
  const { data } = useApi<Stats>(`/api/stats?days=${days}`);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">İstatistik</h1>
        <div className="flex gap-1 rounded-xl bg-black/5 p-1 dark:bg-white/5">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => setDays(r)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${days === r ? "panel shadow-sm" : "muted"}`}
            >
              {r} gün
            </button>
          ))}
        </div>
      </header>

      {!data ? (
        <div className="space-y-3" aria-busy="true" aria-label="Yükleniyor"><div className="skeleton h-28" /><div className="skeleton h-28" /><div className="skeleton h-28" /></div>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Tamamlanan görev" value={String(data.totals.tasks)} num={data.totals.tasks} sub={`${days} günde`} />
            <Tile label="Odak süresi" value={fmtMinutes(data.totals.focus)} num={data.totals.focus} format={(n) => fmtMinutes(Math.round(n))} sub={`günde ort. ${fmtMinutes(Math.round(data.totals.focus / days))}`} />
            <Tile label="Takvimdeki etkinlik" value={`${data.totals.eventHours} sa`} num={data.totals.eventHours} format={(n) => `${Math.round(n * 10) / 10} sa`} sub={`${days} günde`} />
            <Tile
              label="Açık görev"
              value={String(data.totals.open)}
              num={data.totals.open}
              sub={data.totals.overdue ? `⚠ ${data.totals.overdue} gecikmiş` : "gecikmiş yok"}
            />
          </section>

          <TwinCard />
          <CoachCard />
          <AnalizPanel days={days} />

          <div className="grid gap-6 lg:grid-cols-2">
            <BarChart title="Günlük tamamlanan görev" days={data.days} value={(d) => d.tasks} format={(v) => `${v} görev`} />
            <BarChart title="Günlük odak süresi" days={data.days} value={(d) => d.focus} format={(v) => fmtMinutes(v)} />
            <BarChart
              title="Takvimde dolu saat"
              days={data.days}
              value={(d) => d.eventHours}
              format={(v) => `${v} sa`}
            />
            <BarChart
              title="Alışkanlık başarısı"
              days={data.days}
              value={(d) => (d.habitsPlanned ? Math.round((d.habits / d.habitsPlanned) * 100) : 0)}
              format={(v) => `%${v}`}
              max={100}
            />
          </div>

          <section className="card">
            <h2 className="mb-4 font-semibold">Alışkanlıklar · son {days} gün</h2>
            {data.habits.length === 0 && <p className="muted text-sm">Henüz alışkanlık yok.</p>}
            <div className="space-y-3">
              {data.habits.map((h) => (
                <div key={h.id} className="flex items-center gap-3">
                  <span className="w-6 text-center text-lg">{h.icon}</span>
                  <span className="w-24 truncate text-sm sm:w-40">{h.name}</span>
                  <GrowBar className="flex-1" pct={Math.round(h.rate * 100)} bg="var(--chart-a)" />
                  <span className="w-10 text-right text-sm tabular-nums">%{Math.round(h.rate * 100)}</span>
                  <span className="flex w-10 items-center justify-end gap-0.5 text-xs font-semibold text-streak-600 dark:text-streak-500" aria-label={`${h.streak} günlük seri`}><Flame size={12} fill="currentColor" aria-hidden /> {h.streak}</span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, sub, num, format }: { label: string; value: string; sub: string; num?: number; format?: (n: number) => string }) {
  return (
    <div className="card">
      <p className="muted text-xs">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">{num != null ? <CountUp value={num} format={format} /> : value}</p>
      <p className="muted mt-0.5 text-xs">{sub}</p>
    </div>
  );
}

function BarChart({
  title,
  days,
  value,
  format,
  max,
}: {
  title: string;
  days: Day[];
  value: (d: Day) => number;
  format: (v: number) => string;
  max?: number;
}) {
  const vals = days.map(value);
  const top = max ?? Math.max(1, ...vals);
  const total = vals.reduce((a, b) => a + b, 0);
  const cols: Col[] = days.map((d, i) => ({
    key: d.date,
    label: fmtDate(d.date, { day: "numeric", month: days.length > 14 ? "short" : undefined }),
    bars: [{ v: vals[i], bg: BRAND_BG }],
    aria: `${fmtDate(d.date, { day: "numeric", month: "long" })}: ${format(vals[i])}`,
    tip: (
      <>
        <b className="block">{fmtDate(d.date, { day: "numeric", month: "long" })}</b>
        {format(vals[i])}
      </>
    ),
  }));
  return (
    <section className="card">
      <div className="mb-4 flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        <p className="muted text-xs">
          bugün <span className="font-semibold text-[var(--text)] tabular-nums">{format(vals[vals.length - 1] ?? 0)}</span>
          {max == null && <> · toplam {format(total)}</>}
        </p>
      </div>
      <ColumnChart cols={cols} max={top} ariaLabel={title} />
    </section>
  );
}
