"use client";

import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api, fmtMinutes, fmtTime, relDay, ymd } from "@/lib/client";
import type { Task } from "@/lib/types";
import type { Kuyruk } from "./PlanKuyrugu";
import RiskSecenekleri from "./RiskSecenekleri";
import { planBandiOzeti } from "./yeni/risk";
import { emitChanged, toast } from "./toast";

export type YenidenPlan = {
  drops: string[];
  creates: { taskId: string; title: string; start: string; end: string; part?: string }[];
  items: { taskId: string; title: string; from: number[]; to: { start: string; end: string }[]; unplacedMin: number; reason?: string; eventIds?: string[] }[];
};
export type Kaydirma = { moves: { id: string; title: string; fromStart: number; toStart: number; toEnd: number }[]; unfit: { id: string; title: string; reason: string; suggestedDate?: string }[] };
type Sonuc = { kaydirilan: number; yenidenPlanlanan: number; eklenen: number; hedefOturum: number; sigmayan: number; undoIds: string[] };

type Props = {
  gecikmis: Task[];
  kuyruk?: Kuyruk;
  yeniplan?: YenidenPlan;
  kaydirma?: Kaydirma;
  yetismeyenGorev?: Task;
  onDone: () => void;
};

/** Yapılan her adımın geri alma kaydı, uygulanma sırasının tersiyle geri alınır. */
async function hepsiniGeriAl(ids: string[], onDone: () => void) {
  try {
    for (const id of [...ids].reverse()) await api("/api/geri", { body: { id } });
    toast("Geri alındı", "success");
  } catch (e) {
    toast((e as Error).message, "error");
  }
  emitChanged();
  onDone();
}

function ozetMetni(r: Sonuc) {
  const p: string[] = [];
  if (r.kaydirilan) p.push(`${r.kaydirilan} blok kaydırıldı`);
  if (r.yenidenPlanlanan) p.push(`${r.yenidenPlanlanan} iş yeniden planlandı`);
  if (r.eklenen) p.push(`${r.eklenen} blok plana girdi`);
  if (r.hedefOturum) p.push(`hedefler için ${r.hedefOturum} oturum dağıtıldı`);
  if (r.sigmayan) p.push(`${r.sigmayan} iş sığmadı`);
  return p;
}

/**
 * Tek planlama kartı: gecikmiş işler, kayan işler, bekleyen bloklar, hedef açığı ve yetişmeyen işler tek özette;
 * tek düğmeyle "Planı güncelle". Yapılacak bir şey yoksa hiç görünmez.
 */
export default function PlanBandi({ gecikmis, kuyruk, yeniplan, kaydirma, yetismeyenGorev, onDone }: Props) {
  const [busy, setBusy] = useState(false);
  const planned = kuyruk?.planned ?? [];
  const unplanned = kuyruk?.unplanned ?? [];
  const kayan = yeniplan?.items ?? [];
  const moves = kaydirma?.moves ?? [];
  const unfit = kaydirma?.unfit ?? [];
  const goals = kuyruk?.goals ?? 0;
  const risky = unplanned.filter((u) => u.risk);

  const girdi = { gecikmis: gecikmis.length, kayan: kayan.length, kaydirma: moves.length, bekleyenBlok: planned.length, hedefAcigi: goals, yetismeyen: risky.length };
  const ozet = planBandiOzeti(girdi);
  if (!ozet && unfit.length === 0) return null;

  const guncelle = async () => {
    setBusy(true);
    try {
      const r = await api<Sonuc>("/api/plan-guncelle", { body: {} });
      const p = ozetMetni(r);
      if (!p.length) toast("Plan zaten güncel", "info");
      else
        toast(`Planı güncelledim: ${p.join(", ")}`, "success", {
          duration: 12_000,
          action: r.undoIds.length ? { label: "Geri al", onClick: () => hepsiniGeriAl(r.undoIds, onDone) } : undefined,
        });
      emitChanged();
      onDone();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const tut = async (eventIds: string[], ok: string) => {
    setBusy(true);
    try {
      await api("/api/plan-guncelle", { body: { tut: eventIds, sadeceTut: true } });
      toast(ok, "success");
      emitChanged();
      onDone();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const ekleme = async (taskId: string) => {
    setBusy(true);
    try {
      await api(`/api/tasks/${taskId}`, { method: "PATCH", body: { auto_queue: -1 } });
      toast("Bu iş kendiliğinden plana girmeyecek", "success");
      emitChanged();
      onDone();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const when = (iso: string) => `${relDay(ymd(new Date(iso)))} ${fmtTime(iso)}`;
  const taskIds = [...new Set(planned.map((p) => p.taskId))];

  return (
    <section className="card space-y-3" aria-label="Plan">
      <div className="flex items-start gap-3">
        <CalendarClock className="mt-0.5 shrink-0 text-brand-600" aria-hidden />
        <p className="min-w-0 flex-1 text-base font-medium">{ozet || "Bazı işler bugüne sığmıyor"}</p>
      </div>
      <button className="btn-primary min-h-12 w-full justify-center text-base" disabled={busy} onClick={guncelle}>
        Planı güncelle
      </button>

      <details>
        <summary className="muted flex min-h-11 cursor-pointer items-center text-sm font-medium">Ayrıntılar</summary>
        <div className="mt-2 space-y-4 text-sm">
          {gecikmis.length > 0 && (
            <div className="space-y-1">
              <p className="font-semibold">Gecikmiş işler ({gecikmis.length})</p>
              {gecikmis.slice(0, 5).map((t) => (
                <p key={t.id}>
                  {t.title} <span className="muted">· son tarih {t.due ? relDay(t.due) : ""}</span>
                </p>
              ))}
              {gecikmis.length > 5 && (
                <Link href="/gorevler" className="inline-flex min-h-11 items-center font-semibold text-brand-600 hover:underline">
                  +{gecikmis.length - 5} iş daha · Görevler
                </Link>
              )}
            </div>
          )}

          {kayan.length > 0 && (
            <div className="space-y-2">
              <p className="font-semibold">Kayan işler: yeniden planlanacak</p>
              {kayan.map((i) => (
                <div key={i.taskId} className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{i.title}</p>
                    <p className="muted">
                      {i.from.map((f) => `${relDay(ymd(new Date(f)))} ${fmtTime(new Date(f))}`).join(", ")} →{" "}
                      {i.to.length ? i.to.map((t) => when(t.start)).join(", ") : "boş yer bulunamadı"}
                      {i.unplacedMin > 0 && i.to.length > 0 && ` · ${fmtMinutes(i.unplacedMin)} sığmadı`}
                    </p>
                    {i.reason && <p className="muted">Neden: {i.reason}</p>}
                  </div>
                  {i.eventIds && i.eventIds.length > 0 && (
                    <button className="btn-ghost min-h-11" disabled={busy} onClick={() => tut(i.eventIds!, "Bu iş olduğu yerde kalacak")}>
                      Bunu taşıma
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {moves.length > 0 && (
            <div className="space-y-1">
              <p className="font-semibold">Uyanma saatine göre kaydırılacak</p>
              {moves.map((m) => (
                <p key={m.id}>
                  {m.title}{" "}
                  <span className="muted">
                    · {fmtTime(new Date(m.fromStart))} → {fmtTime(new Date(m.toStart))}–{fmtTime(new Date(m.toEnd))}
                  </span>
                </p>
              ))}
            </div>
          )}
          {unfit.length > 0 && (
            <p className="muted">
              Bugüne sığmadı: {unfit.map((u) => `${u.title} (${u.reason}${u.suggestedDate ? `, öneri: ${relDay(u.suggestedDate)}` : ""})`).join(", ")}
            </p>
          )}

          {planned.length > 0 && (
            <div className="space-y-1">
              <p className="font-semibold">Plana girmeyi bekleyen {planned.length} blok</p>
              {planned.slice(0, 6).map((p) => (
                <p key={`${p.taskId}:${p.start}`}>
                  {p.title} <span className="muted">· {when(p.start)}–{fmtTime(p.end)}</span>
                </p>
              ))}
              {planned.length > 6 && <p className="muted">+{planned.length - 6} blok daha</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                {taskIds.slice(0, 4).map((id) => (
                  <button key={id} className="btn-ghost min-h-11" disabled={busy} onClick={() => ekleme(id)}>
                    Ekleme: {planned.find((p) => p.taskId === id)?.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          {goals > 0 && <p>Haftalık proje hedefinde {goals} oturumluk açık var; güncelleyince kalan günlere dağıtılır.</p>}

          {risky.length > 0 && (
            <div className="space-y-2">
              <p className="font-semibold">Yetişmeyen işler</p>
              {risky.slice(0, 3).map((u) => (
                <p key={u.taskId}>
                  {u.title}: <span className="muted">{u.reason}</span>
                </p>
              ))}
              {yetismeyenGorev && <RiskSecenekleri key={yetismeyenGorev.id} task={yetismeyenGorev} />}
            </div>
          )}

          <Link href="/planla" className="inline-flex min-h-11 items-center font-semibold text-brand-600 hover:underline">
            Planı elle ayarla
          </Link>
        </div>
      </details>
    </section>
  );
}
