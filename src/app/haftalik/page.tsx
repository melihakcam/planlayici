"use client";

import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import AreaIcon from "@/components/AreaIcon";
import CoachCard from "@/components/CoachCard";
import HaftaOzet from "@/components/HaftaOzet";
import HaftaGozden from "@/components/HaftaGozden";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ColumnChart, type Col } from "@/components/charts";
import { CountUp } from "@/components/motion";
import SeriRozeti from "@/components/SeriRozeti";
import TutarlilikHaritasi from "@/components/TutarlilikHaritasi";
import { emitChanged, toast } from "@/components/toast";
import { api, fmtDate, fmtMinutes, relDay, useApi } from "@/lib/client";
import type { ProjectStats } from "@/lib/types";

type Week = {
  start: string;
  end: string;
  days: { date: string; tasks: number; focus: number; busyHours: number; taskHours: number }[];
  done: { id: string; title: string; project_id: string | null }[];
  open: { id: string; title: string; due: string; project_id: string | null }[];
  projects: ProjectStats[];
  habitRate: number | null;
  moodAvg: number | null;
  focusTotal: number;
  note: string;
};

const MOOD = ["", "😞", "😕", "😐", "🙂", "😄"];

export default function WeekPage() {
  const [offset, setOffset] = useState(0);
  const week = useApi<Week>(`/api/week?offset=${offset}`);
  const [note, setNote] = useState("");
  const [planning, setPlanning] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const w = week.data;

  useEffect(() => {
    if (w) setNote(w.note);
  }, [w]);

  const saveNote = (v: string) => {
    setNote(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => api("/api/week", { method: "PUT", body: { offset, note: v } }), 700);
  };

  const planWeek = async () => {
    setPlanning(true);
    try {
      const r = await api<{ planned: unknown[]; unplanned: unknown[] }>("/api/schedule", { body: { days: 7 } });
      toast(`${r.planned.length} iş bu haftaya yerleştirildi${r.unplanned.length ? `, ${r.unplanned.length} iş sığmadı` : ""}`, "success");
      emitChanged();
      week.reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setPlanning(false);
    }
  };

  const maxH = Math.max(1, ...(w?.days ?? []).map((d) => d.busyHours + d.taskHours));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Haftalık</h1>
          <p className="muted text-sm">
            {w ? `${fmtDate(w.start, { day: "numeric", month: "long" })} – ${fmtDate(w.end, { day: "numeric", month: "long" })}` : "…"}
          </p>
        </div>
        <div className="flex gap-1">
          <button className="btn-ghost p-2" onClick={() => setOffset(offset - 1)} aria-label="Önceki hafta">
            <ChevronLeft size={18} />
          </button>
          <button className="btn-ghost" onClick={() => setOffset(0)} disabled={offset === 0}>
            Bu hafta
          </button>
          <button className="btn-ghost p-2" onClick={() => setOffset(offset + 1)} aria-label="Sonraki hafta">
            <ChevronRight size={18} />
          </button>
          {offset >= 0 && (
            <button className="btn-primary ml-2" onClick={planWeek} disabled={planning}>
              <Sparkles size={16} /> {planning ? "Planlanıyor…" : "Haftayı planla"}
            </button>
          )}
        </div>
      </header>

      {offset === 0 && <SeriRozeti tone="dark" />}
      {offset === 0 && <TutarlilikHaritasi />}

      {!w ? (
        <div className="space-y-3" aria-busy="true" aria-label="Yükleniyor"><div className="skeleton h-28" /><div className="skeleton h-28" /><div className="skeleton h-28" /></div>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Tamamlanan iş" value={String(w.done.length)} num={w.done.length} />
            <Tile label="Odak süresi" value={fmtMinutes(w.focusTotal)} num={w.focusTotal} format={(n) => fmtMinutes(Math.round(n))} />
            <Tile label="Alışkanlık başarısı" value={w.habitRate == null ? "–" : `%${Math.round(w.habitRate * 100)}`} />
            <Tile label="Ruh hali" value={w.moodAvg == null ? "–" : `${MOOD[Math.round(w.moodAvg)]} ${w.moodAvg}`} />
          </section>

          <section className="card">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold">Günlerin doluluğu</h2>
              <span className="muted flex items-center gap-3 text-xs">
                <span>
                  <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-brand-600" />
                  Görev blokları
                </span>
                <span>
                  <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-slate-400" />
                  Diğer etkinlikler
                </span>
              </span>
            </div>
            <ColumnChart
              mode="stack"
              height={150}
              max={maxH}
              ariaLabel="Günlerin doluluğu"
              yLabel={(v) => `${Math.round(v * 10) / 10} sa`}
              cols={w.days.map<Col>((d) => ({
                key: d.date,
                label: fmtDate(d.date, { weekday: "short" }),
                aria: `${fmtDate(d.date, { weekday: "long", day: "numeric", month: "long" })}: görev blokları ${d.taskHours} saat, diğer etkinlikler ${d.busyHours} saat, tamamlanan iş ${d.tasks}`,
                bars: [
                  { v: d.busyHours, bg: "#94a3b8" },
                  { v: d.taskHours, bg: "linear-gradient(to top, var(--g2), var(--g3))" },
                ],
                tip: (
                  <>
                    <b className="block">{fmtDate(d.date, { weekday: "long", day: "numeric", month: "long" })}</b>
                    Görev blokları: {d.taskHours} sa
                    <br />
                    Diğer etkinlikler: {d.busyHours} sa
                    <br />
                    Tamamlanan iş: {d.tasks}
                  </>
                ),
              }))}
            />
          </section>

          {offset === 0 && <CoachCard />}
          {offset === 0 && <HaftaGozden />}

          <HaftaOzet offset={offset} />

          {w.projects.length > 0 && (
            <section className="card space-y-3">
              <h2 className="font-semibold">Proje dengesi</h2>
              {w.projects.map((p) => {
                const total = p.week_done_h + p.week_planned_h;
                const status = p.weekly_hours === 0 ? null : total >= p.weekly_hours ? "ok" : p.week_done_h === 0 && total === 0 ? "warn" : null;
                return (
                  <div key={p.id} className="flex items-center gap-3 text-sm">
                    <span className="w-40 shrink-0 truncate">
                      <AreaIcon area={p.area} className="mr-1 inline" /> {p.name}
                    </span>
                    <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                      <div style={{ width: `${Math.min(100, (p.week_done_h / Math.max(p.weekly_hours, total, 0.1)) * 100)}%`, background: p.color }} />
                      <div style={{ width: `${Math.min(100, (p.week_planned_h / Math.max(p.weekly_hours, total, 0.1)) * 100)}%`, background: p.color, opacity: 0.35 }} />
                    </div>
                    <span className="w-28 shrink-0 text-right text-xs tabular-nums">
                      {p.week_done_h}
                      {p.week_planned_h > 0 && <span className="muted">+{p.week_planned_h}</span>}
                      {p.weekly_hours > 0 && ` / ${p.weekly_hours}`} sa{" "}
                      {status === "ok" && <CheckCircle2 size={14} className="inline text-success-600" aria-label="Hedef tamam" />}
                      {status === "warn" && <AlertTriangle size={14} className="inline text-amber-600" aria-label="Bu hafta hiç zaman ayrılmadı" />}
                    </span>
                  </div>
                );
              })}
              <p className="muted text-xs">Koyu: yapılan · Açık: planlanan. Hedefini Projeler sayfasından belirle.</p>
            </section>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="card">
              <h2 className="mb-2 font-semibold">Bu hafta tamamlananlar ({w.done.length})</h2>
              {w.done.length === 0 && <p className="muted text-sm">Henüz yok.</p>}
              <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
                {w.done.map((t) => (
                  <li key={t.id}>✓ {t.title}</li>
                ))}
              </ul>
            </section>
            <section className="card">
              <h2 className="mb-2 font-semibold">Bu haftaya tarihli, bekleyenler ({w.open.length})</h2>
              {w.open.length === 0 && <p className="muted text-sm">Bekleyen yok</p>}
              <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
                {w.open.map((t) => (
                  <li key={t.id} className="flex justify-between gap-2">
                    <span className="truncate">{t.title}</span>
                    <span className="muted shrink-0 text-xs">{relDay(t.due)}</span>
                  </li>
                ))}
              </ul>
              {w.open.length > 0 && offset === 0 && (
                <Link href="/planla" className="mt-2 inline-block text-sm text-brand-600 hover:underline">
                  Sabah planında ele al →
                </Link>
              )}
            </section>
          </div>

          <section className="card">
            <h2 className="mb-2 font-semibold">Haftanın notu</h2>
            <textarea
              className="input min-h-28"
              placeholder={"Neler iyi gitti? Ne zorladı? Gelecek hafta neye odaklanacağım?"}
              value={note}
              onChange={(e) => saveNote(e.target.value)}
            />
          </section>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, num, format }: { label: string; value: string; num?: number; format?: (n: number) => string }) {
  return (
    <div className="card">
      <p className="muted text-xs">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">{num != null ? <CountUp value={num} format={format} /> : value}</p>
    </div>
  );
}
