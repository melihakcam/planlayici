"use client";

import { useEffect, useState } from "react";
import TaskActions from "@/components/TaskActions";
import { emitChanged, onChanged, toast } from "@/components/toast";
import { api, fmtDate, fmtMinutes, fmtTime, useApi, ymd } from "@/lib/client";
import type { ProjectStats, Task } from "@/lib/types";

type Hafta = { days: { taskHours: number }[]; done: unknown[]; focusTotal: number; projects: ProjectStats[] };
type Denge = {
  days: { date: string; yukMin: number; sinirMin: number; crowded: boolean }[];
  moves: { id: string; title: string; from: number; to: number }[];
};
const ADIMLAR = ["Geçen hafta", "Taşınanlar", "Hedefler", "Sıkışık günler"];
const gunSaat = (ms: number) => `${fmtDate(ymd(new Date(ms)), { weekday: "short" })} ${fmtTime(new Date(ms))}`;

/** Pazar gözden geçirmesi: dört kısa adım. */
export default function HaftaGozden() {
  const [adim, setAdim] = useState(0);
  const hafta = useApi<Hafta>("/api/week?offset=0");
  const tasks = useApi<Task[]>("/api/tasks");
  const projects = useApi<ProjectStats[]>("/api/projects");
  const denge = useApi<Denge>("/api/denge");
  const [busy, setBusy] = useState(false);
  useEffect(() =>
    onChanged(() => {
      tasks.reload();
      projects.reload();
      denge.reload();
    }),
  );

  const bugun = ymd(new Date());
  const tasinan = (tasks.data ?? []).filter(
    (t) => t.status === "todo" && !t.parent_id && (t.postponed > 0 || (t.due && t.due < bugun) || (t.planned_date && t.planned_date < bugun)),
  );
  const w = hafta.data;

  const hedefKaydet = async (p: ProjectStats, saat: number) => {
    try {
      await api(`/api/projects/${p.id}`, { method: "PATCH", body: { weekly_hours: saat } });
      emitChanged();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const dengele = async () => {
    setBusy(true);
    try {
      const r = await api<{ moved: number }>("/api/denge", { method: "POST" });
      toast(`${r.moved} blok taşındı; Bugün ekranından geri alabilirsin`, "success");
      emitChanged();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card space-y-3" aria-label="Haftalık gözden geçirme">
      <div className="flex flex-wrap gap-1">
        {ADIMLAR.map((a, i) => (
          <button key={a} className={`min-h-11 ${i === adim ? "btn-primary" : "btn-ghost"}`} aria-current={i === adim ? "step" : undefined} onClick={() => setAdim(i)}>
            {i + 1}. {a}
          </button>
        ))}
      </div>

      {adim === 0 && w && (
        <div className="space-y-1 text-sm">
          <p>
            Planlanan iş: <b>{fmtMinutes(Math.round(w.days.reduce((a, d) => a + d.taskHours, 0) * 60))}</b> · Odak: <b>{fmtMinutes(w.focusTotal)}</b> · Biten: <b>{w.done.length}</b>
          </p>
          {w.projects
            .filter((p) => p.weekly_hours > 0)
            .map((p) => (
              <p key={p.id}>
                {p.name}: {p.week_done_h} / {p.weekly_hours} sa
              </p>
            ))}
        </div>
      )}
      {adim === 1 && (
        <div className="space-y-2">
          {tasinan.length === 0 && <p className="muted text-sm">Taşınan iş yok.</p>}
          {tasinan.slice(0, 12).map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 truncate text-sm">{t.title}</span>
              <TaskActions taskId={t.id} actions={["ertele", "yeniden", "birak"]} onDone={tasks.reload} />
            </div>
          ))}
        </div>
      )}
      {adim === 2 && (
        <div className="space-y-2">
          <p className="muted text-sm">Gelecek haftanın proje saat hedefleri.</p>
          {(projects.data ?? [])
            .filter((p) => p.status === "active")
            .map((p) => (
              <label key={p.id} className="flex min-h-11 items-center justify-between gap-3 text-sm">
                {p.name}
                <input
                  type="number"
                  className="input w-24"
                  min={0}
                  max={80}
                  defaultValue={p.weekly_hours}
                  onBlur={(e) => Number(e.target.value) !== p.weekly_hours && hedefKaydet(p, Number(e.target.value) || 0)}
                />
              </label>
            ))}
        </div>
      )}
      {adim === 3 && denge.data && (
        <div className="space-y-2 text-sm">
          {denge.data.days.map((d) => (
            <p key={d.date} className={d.crowded ? "font-semibold" : "muted"}>
              {fmtDate(d.date, { weekday: "long", day: "numeric", month: "short" })}: {fmtMinutes(d.yukMin)} / {fmtMinutes(d.sinirMin)}
              {d.crowded && " · sıkışık"}
            </p>
          ))}
          {denge.data.moves.length === 0 ? (
            <p className="muted">Taşınması gereken blok yok.</p>
          ) : (
            <>
              {denge.data.moves.map((m) => (
                <p key={m.id}>
                  {m.title}: {gunSaat(m.from)} → {gunSaat(m.to)}
                </p>
              ))}
              <button className="btn-primary" disabled={busy} onClick={dengele}>
                Dengelemeyi uygula
              </button>
            </>
          )}
        </div>
      )}
      {adim < 3 && (
        <button className="btn-ghost" onClick={() => setAdim(adim + 1)}>
          İleri
        </button>
      )}
    </section>
  );
}
