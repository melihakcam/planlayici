"use client";

import type { EventDropArg, EventInput } from "@fullcalendar/core";
import trLocale from "@fullcalendar/core/locales/tr";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin, { Draggable, type EventResizeDoneArg } from "@fullcalendar/interaction";
import listPlugin from "@fullcalendar/list";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import { Check, GripVertical, Move, Sparkles, Timer, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import EventModal, { type EventDraft } from "@/components/EventModal";
import { hepsiniGeriAl, planiGuncelleIstemci } from "@/components/planGuncelle";
import { onChanged, toast } from "@/components/toast";
import VardiyaEkle from "@/components/VardiyaEkle";
import { addDays, api, fmtMinutes, fmtTime, toLocalInput, useApi, ymd } from "@/lib/client";
import { isWorkTitle } from "@/lib/engine/place";
import { banaDusenIs, oneriListesi, uykuVardiyaCakismasi, type Oneri, type OneriBlok, type SabitBlok } from "@/lib/plan-oneri";
import { eventColor, PRIORITY_COLOR, PRIORITY_GOOGLE_COLOR, type CalendarRow, type EventRow, type Task } from "@/lib/types";

function toFc(e: EventRow): EventInput {
  const color = eventColor(e);
  return {
    id: e.id,
    title: `${e.recurring_event_id || e.series_id ? "↻ " : ""}${e.task_id ? "✓ " : ""}${e.title}`,
    start: e.start,
    end: e.end,
    allDay: Boolean(e.all_day),
    backgroundColor: color,
    borderColor: color,
    editable: e.writable !== 0,
    extendedProps: { row: e },
  };
}

type YeniPlan = { drops: string[]; creates: OneriBlok[] };
type YarinPlan = { plannedAt: string | null; existing: unknown[]; planned: OneriBlok[] };
type Sheet = { tur: "oneri"; oneri: Oneri } | { tur: "blok"; row: EventRow } | { tur: "tasi" | "sure"; row?: EventRow; oneri?: Oneri };

const HIDDEN_KEY = "planlayici:hiddenCalendars";

function loadHidden(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

export default function CalendarView() {
  const cal = useRef<FullCalendar>(null);
  const taskBox = useRef<HTMLDivElement>(null);
  const settings = useApi<{ weekStart: number; workStart: string; workEnd: string }>("/api/settings");
  const tasks = useApi<Task[]>("/api/tasks");
  const [modal, setModal] = useState<{ event?: EventRow | null; draft?: EventDraft | null } | null>(null);
  const [planning, setPlanning] = useState(false);
  const [mobile, setMobile] = useState(false);
  const calendars = useApi<CalendarRow[]>("/api/calendars");
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const yeni = useApi<YeniPlan>("/api/yeniplan");
  const yarin = useApi<YarinPlan>("/api/yarin");
  // Bugün ekranının plan bandındaki bekleyen yerleşim: takvimde aynı öneri blokları olarak görünür
  const kuyruk = useApi<{ planned: OneriBlok[] }>("/api/kuyruk");
  const who = useApi<{ me: string }>("/api/kullanicilar");
  // Görünen günlerin uyku ve vardiya blokları: sürükleyip üstlerine bırakınca uyarı için
  const [aralik, setAralik] = useState<{ from: string; gun: number } | null>(null);
  const sabit = useApi<{ sabit: SabitBlok[] }>(aralik ? `/api/bugun?from=${aralik.from}&gun=${aralik.gun}` : null);
  const sabitRef = useRef<SabitBlok[]>([]);
  sabitRef.current = sabit.data?.sabit ?? [];
  const satirlar = useRef<EventRow[]>([]);
  const [vardiyaAcik, setVardiyaAcik] = useState(false);
  const [sayfa, setSayfa] = useState<Sheet | null>(null);
  const [duzen, setDuzen] = useState<Record<string, { start: string; end: string }>>({});
  const [alan, setAlan] = useState({ a: "", b: "" });
  const [isleniyor, setIsleniyor] = useState(false);
  const suppressClick = useRef(false);
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;

  useEffect(() => {
    setMobile(window.innerWidth < 768);
    setHidden(loadHidden());
  }, []);

  const toggleVisible = (id: string) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setHidden(next);
    hiddenRef.current = next;
    try {
      localStorage.setItem(HIDDEN_KEY, JSON.stringify([...next]));
    } catch {}
    cal.current?.getApi().refetchEvents();
  };
  const visibleCals = (calendars.data ?? []).filter((c) => c.selected);

  const refetch = () => {
    cal.current?.getApi().refetchEvents();
    tasks.reload();
    calendars.reload();
    yeni.reload();
    yarin.reload();
    kuyruk.reload();
    sabit.reload();
  };
  useEffect(() => onChanged(refetch));

  // Planlanmamış görevler takvime sürüklenebilir
  useEffect(() => {
    if (!taskBox.current) return;
    const d = new Draggable(taskBox.current, {
      itemSelector: ".fc-task",
      eventData: (el) => ({
        title: el.dataset.title,
        duration: { minutes: Number(el.dataset.duration) || 30 },
        create: false,
      }),
    });
    return () => d.destroy();
  }, [settings.data]);

  // Plana girmeyi bekleyen (onaysız) öneri blokları
  const oneriler: Oneri[] = oneriListesi({ kuyruk: kuyruk.data, yeniplan: yeni.data, yarin: yarin.data }).map((o) => ({ ...o, ...(duzen[o.key] ?? {}) }));
  const oneriEvents: EventInput[] = oneriler.map((o) => ({
    id: `oneri:${o.key}`,
    title: `Öneri · ${o.title}${o.part ? ` (${o.part})` : ""}`,
    start: o.start,
    end: o.end,
    classNames: ["oneri-blok"],
    editable: false,
    extendedProps: { oneri: o },
  }));

  /** Uyku ya da vardiyaya denk gelen saat için uyarı metni */
  const cakisma = (start: number, end: number, haric?: string) => {
    const vardiyalar = satirlar.current
      .filter((r) => !r.all_day && !r.task_id && isWorkTitle(r.title))
      .map((r) => ({ id: r.id, start: r.start_ms, end: r.end_ms }));
    const c = uykuVardiyaCakismasi(start, end, sabitRef.current, vardiyalar, haric);
    return c ? (c.tur === "uyku" ? "Bu saat uyku saatine denk geliyor" : "Bu saat vardiyana denk geliyor") : null;
  };

  const kabulEt = async (o: Oneri) => {
    setIsleniyor(true);
    try {
      const uyari = cakisma(Date.parse(o.start), Date.parse(o.end));
      if (o.kaynak === "kuyruk") {
        // Tek blok, gerekirse taşınan saatiyle; geri alınabilir
        const r = await api<{ count: number; undoId?: string }>("/api/kuyruk", { body: { tek: o } });
        if (!r.count) toast("Bu blok zaten plana alınmış", "info");
        else
          toast(uyari ? `Öneri plana alındı. ${uyari}.` : "Öneri plana alındı", uyari ? "error" : "success", {
            duration: 12_000,
            action: r.undoId ? { label: "Geri al", onClick: () => hepsiniGeriAl([r.undoId!], refetch) } : undefined,
          });
      } else {
        const kendi = oneriler.filter((x) => x.kaynak === o.kaynak).map((x) => ({ taskId: x.taskId, start: x.start, end: x.end, part: x.part, reason: x.reason }));
        if (o.kaynak === "yeniplan") await api("/api/yeniplan", { body: { onayla: true, drops: yeni.data?.drops ?? [], creates: kendi } });
        else await api("/api/yarin", { body: { onayla: true, creates: kendi } });
        toast(kendi.length > 1 ? `${kendi.length} öneri plana alındı` : "Öneri plana alındı", "success");
      }
      setSayfa(null);
      setDuzen({});
      refetch();
    } catch (e) {
      toast((e as Error).message, "error");
      refetch();
    } finally {
      setIsleniyor(false);
    }
  };

  /** Bugün ekranındaki "Planı güncelle" ile aynı eylem */
  const hepsiniGuncelle = async () => {
    setIsleniyor(true);
    await planiGuncelleIstemci(refetch);
    setIsleniyor(false);
    setSayfa(null);
    setDuzen({});
  };

  const zamanUygula = async () => {
    if (!sayfa || (sayfa.tur !== "tasi" && sayfa.tur !== "sure")) return;
    const bas = new Date(alan.a);
    const bit = new Date(alan.b);
    if (isNaN(bas.getTime()) || isNaN(bit.getTime()) || bit <= bas) return toast("Bitiş başlangıçtan sonra olmalı", "error");
    if (sayfa.oneri) {
      setDuzen({ ...duzen, [sayfa.oneri.key]: { start: bas.toISOString(), end: bit.toISOString() } });
      setSayfa({ tur: "oneri", oneri: { ...sayfa.oneri, start: bas.toISOString(), end: bit.toISOString() } });
      return;
    }
    setIsleniyor(true);
    try {
      const row = sayfa.row!;
      await api(`/api/events/${row.id}`, { method: "PATCH", body: { start: bas.toISOString(), end: bit.toISOString(), allDay: false } });
      setSayfa(null);
      refetch();
      uyar(cakisma(bas.getTime(), bit.getTime(), row.id), () => api(`/api/events/${row.id}`, { method: "PATCH", body: { start: row.start, end: row.end, allDay: false } }));
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setIsleniyor(false);
    }
  };

  const blokSil = async (row: EventRow) => {
    setIsleniyor(true);
    try {
      await api(`/api/events/${row.id}`, { method: "DELETE" });
      setSayfa(null);
      refetch();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setIsleniyor(false);
    }
  };

  const zamanAc = (tur: "tasi" | "sure", row?: EventRow, oneri?: Oneri) => {
    const b = new Date(row ? row.start : oneri!.start);
    const e = new Date(row ? row.end : oneri!.end);
    setAlan({ a: toLocalInput(b), b: toLocalInput(e) });
    setSayfa({ tur, row, oneri });
  };

  // Takvimde süresinin tamamı ayrılmamış işler (parçalı işlerde kalan kısım)
  // Yalnızca kullanıcının kendi planına giren işler: başkasına atanmış ortak iş bu takvime blok olarak yazılmaz
  const unscheduled = (tasks.data ?? [])
    .filter((t) => t.status === "todo" && !t.parent_id && (t.scheduled_min ?? 0) < t.duration_min && banaDusenIs(t, who.data?.me))
    .map((t) => ({ ...t, left: t.duration_min - (t.scheduled_min ?? 0) }));

  /** Uyku ya da vardiyanın üstüne bırakılınca uyarır; "Geri al" değişikliği geri çevirir. */
  const uyar = (metin: string | null, geriAl: () => Promise<unknown>) => {
    if (!metin) return;
    toast(`${metin}. Yine de bıraktım.`, "error", {
      duration: 12_000,
      action: {
        label: "Geri al",
        onClick: async () => {
          try {
            await geriAl();
          } catch (e) {
            toast((e as Error).message, "error");
          }
          refetch();
        },
      },
    });
  };

  const move = async (info: EventDropArg | EventResizeDoneArg) => {
    const ev = info.event;
    const eski = info.oldEvent;
    const allDay = ev.allDay;
    const start = allDay ? ymd(ev.start!) : ev.start!.toISOString();
    const end = allDay
      ? ymd(ev.end ?? addDays(ev.start!, 1))
      : (ev.end ?? new Date(ev.start!.getTime() + 3_600_000)).toISOString();
    try {
      await api(`/api/events/${ev.id}`, { method: "PATCH", body: { start, end, allDay } });
    } catch (e) {
      info.revert();
      toast((e as Error).message, "error");
      return;
    }
    if (allDay || !eski.start) return;
    const eskiBitis = eski.end ?? new Date(eski.start.getTime() + 3_600_000);
    uyar(cakisma(Date.parse(start), Date.parse(end), ev.id), async () => {
      await api(`/api/events/${ev.id}`, { method: "PATCH", body: { start: eski.start!.toISOString(), end: eskiBitis.toISOString(), allDay: false } });
    });
  };

  const plan = async () => {
    setPlanning(true);
    try {
      const r = await api<{ planned: unknown[]; unplanned: unknown[] }>("/api/schedule", { body: {} });
      toast(`${r.planned.length} görev planlandı${r.unplanned.length ? `, ${r.unplanned.length} görev sığmadı` : ""}`, "success");
      refetch();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setPlanning(false);
    }
  };

  const simdi = new Date();
  const scrollTime = `${String(Math.max(0, simdi.getHours() - 1)).padStart(2, "0")}:${String(simdi.getMinutes()).padStart(2, "0")}:00`;
  const bugunGorevleri = ymd(simdi);
  const panelIsleri = unscheduled.filter(
    (t) => (!t.due && !t.planned_date) || (t.due && t.due <= bugunGorevleri) || t.planned_date === bugunGorevleri,
  );

  if (!settings.data) return <div className="muted p-8 text-sm">Yükleniyor…</div>;

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <div className="card min-w-0 flex-1 p-2 sm:p-4">
        <div className="mb-2 flex gap-2 lg:hidden">
          <button className="btn-primary min-h-11 flex-1" onClick={plan} disabled={planning || unscheduled.length === 0}>
            <Sparkles size={16} /> {planning ? "Planlanıyor…" : "Akıllı planla"}
          </button>
          <button type="button" className="btn-ghost min-h-11 shrink-0" aria-expanded={vardiyaAcik} onClick={() => setVardiyaAcik(!vardiyaAcik)}>
            {vardiyaAcik ? "Vazgeç" : "+ Vardiya"}
          </button>
        </div>
        {vardiyaAcik && <VardiyaEkle className="mb-2 lg:hidden" onEklendi={() => setVardiyaAcik(false)} />}
        <FullCalendar
          ref={cal}
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
          locale={trLocale}
          firstDay={settings.data.weekStart}
          initialView={mobile ? "timeGridDay" : "timeGridWeek"}
          headerToolbar={{
            left: "prev,next today",
            center: "title",
            right: mobile ? "timeGridDay,timeGridThreeDay,timeGridWeek,dayGridMonth" : "dayGridMonth,timeGridWeek,timeGridThreeDay,timeGridDay,listWeek",
          }}
          height={mobile ? "calc(100dvh - 17rem)" : "calc(100vh - 7rem)"}
          expandRows={false}
          slotMinTime="00:00:00"
          slotMaxTime="24:00:00"
          snapDuration="00:05:00"
          allDayText="Tüm gün"
          datesSet={(info) => {
            const from = ymd(info.start);
            const gun = Math.max(1, Math.round((info.end.getTime() - info.start.getTime()) / 864e5));
            setAralik((a) => (a && a.from === from && a.gun === gun ? a : { from, gun }));
          }}
          views={{ timeGridThreeDay: { type: "timeGrid", duration: { days: 3 }, buttonText: "3 gün" } }}
          nowIndicator
          editable={!mobile}
          eventStartEditable={!mobile}
          eventDurationEditable={!mobile}
          droppable={!mobile}
          selectable={!mobile}
          selectMirror
          dateClick={(info) => {
            if (!mobile || info.allDay) return;
            setModal({ draft: { start: info.date, end: new Date(info.date.getTime() + 3_600_000), allDay: false } });
          }}
          eventDidMount={(arg) => {
            if (!mobile) return;
            let t: ReturnType<typeof setTimeout> | undefined;
            const iptal = () => clearTimeout(t);
            arg.el.addEventListener("pointerdown", () => {
              t = setTimeout(() => {
                const row = arg.event.extendedProps.row as EventRow | undefined;
                if (row && row.writable !== 0) {
                  navigator.vibrate?.(15);
                  suppressClick.current = true;
                  setSayfa({ tur: "blok", row });
                }
              }, 500);
            });
            for (const ev of ["pointerup", "pointerleave", "pointercancel", "pointermove"]) arg.el.addEventListener(ev, iptal);
          }}
          dayMaxEvents
          scrollTime={scrollTime}
          businessHours={{ startTime: settings.data.workStart, endTime: settings.data.workEnd, daysOfWeek: [0, 1, 2, 3, 4, 5, 6] }}
          slotLabelFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
          eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
          eventSources={[
            {
              events: async (info: { start: Date; end: Date }) =>
                {
                  const rows = await api<EventRow[]>(`/api/events?start=${info.start.toISOString()}&end=${info.end.toISOString()}`);
                  satirlar.current = rows;
                  return rows.filter((e) => !hiddenRef.current.has(e.calendar_id)).map(toFc);
                },
            },
            { events: oneriEvents },
          ]}
          select={(info) => {
            setModal({ draft: { start: info.start, end: info.end, allDay: info.allDay } });
            info.view.calendar.unselect();
          }}
          eventClick={(info) => {
            const o = info.event.extendedProps.oneri as Oneri | undefined;
            if (o) return setSayfa({ tur: "oneri", oneri: o });
            if (suppressClick.current) {
              suppressClick.current = false;
              return;
            }
            setModal({ event: info.event.extendedProps.row as EventRow });
          }}
          eventDrop={move}
          eventResize={move}
          drop={async (info) => {
            const el = info.draggedEl as HTMLElement;
            const minutes = Number(el.dataset.duration) || 30;
            const start = info.date;
            try {
              const yeniBlok = await api<EventRow>("/api/events", {
                body: {
                  title: el.dataset.title,
                  allDay: info.allDay,
                  start: info.allDay ? ymd(start) : start.toISOString(),
                  end: info.allDay ? ymd(addDays(start, 1)) : new Date(start.getTime() + minutes * 60_000).toISOString(),
                  taskId: el.dataset.id,
                  colorId: PRIORITY_GOOGLE_COLOR[Number(el.dataset.priority)] ?? null,
                },
              });
              refetch();
              if (!info.allDay) uyar(cakisma(start.getTime(), start.getTime() + minutes * 60_000), () => api(`/api/events/${yeniBlok.id}`, { method: "DELETE" }));
            } catch (e) {
              toast((e as Error).message, "error");
            }
          }}
        />
      </div>

      <aside className="card hidden w-full shrink-0 lg:block lg:w-72">
        {visibleCals.length > 1 && (
          <div className="mb-4 border-b border-theme pb-4">
            <h2 className="mb-2 font-semibold">Takvimler</h2>
            <ul className="space-y-0.5">
              {visibleCals.map((c) => (
                <li key={c.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg px-1 py-1 text-sm hover:bg-black/5 dark:hover:bg-white/5">
                    <input
                      type="checkbox"
                      checked={!hidden.has(c.id)}
                      onChange={() => toggleVisible(c.id)}
                      style={{ accentColor: c.color }}
                    />
                    <span className="min-w-0 flex-1 truncate">{c.summary}</span>
                    {c.access_role === "reader" && <span className="muted text-[10px]">salt okunur</span>}
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Planlanmamış işler</h2>
          <span className="muted text-xs">{panelIsleri.length}</span>
        </div>
        <p className="muted mb-3 text-xs">Tarihsiz, gecikmiş ve bugünkü işler. Takvime sürükleyip bırakın; o saate blok oluşur.</p>
        <button className="btn-primary mb-3 w-full" onClick={plan} disabled={planning || unscheduled.length === 0}>
          <Sparkles size={16} /> {planning ? "Planlanıyor…" : "Akıllı planla"}
        </button>
        <div ref={taskBox} className="max-h-[50vh] space-y-2 overflow-y-auto">
          {panelIsleri.length === 0 && <p className="muted py-4 text-center text-sm">Hepsi planlandı</p>}
          {panelIsleri.map((t) => (
            <div
              key={t.id}
              className="fc-task flex min-h-11 cursor-grab items-center gap-2 rounded-lg border border-theme p-2 text-sm active:cursor-grabbing"
              data-id={t.id}
              data-title={t.title}
              data-duration={t.chunk_min ? Math.min(t.chunk_min, t.left) : t.left}
              data-priority={t.priority}
              style={{ borderLeft: `4px solid ${PRIORITY_COLOR[t.priority]}` }}
            >
              <GripVertical size={14} className="muted shrink-0" />
              <span className="min-w-0 flex-1 truncate">{t.title}</span>
              <span className="muted shrink-0 text-xs">{t.left < t.duration_min ? `${fmtMinutes(t.left)} kaldı` : fmtMinutes(t.duration_min)}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 border-t border-theme pt-4">
          <h2 className="mb-2 font-semibold">Vardiya ekle</h2>
          <VardiyaEkle />
        </div>
      </aside>

      {sayfa && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center" onClick={() => setSayfa(null)}>
          <div role="dialog" aria-modal className="card w-full max-w-sm space-y-2 rounded-b-none p-4 sm:rounded-b-2xl" onClick={(e) => e.stopPropagation()}>
            {sayfa.tur === "oneri" && (
              <>
                <p className="font-semibold">{sayfa.oneri.title}{sayfa.oneri.part ? ` (${sayfa.oneri.part})` : ""}</p>
                <p className="muted text-sm">
                  Öneri · {fmtTime(sayfa.oneri.start)}–{fmtTime(sayfa.oneri.end)} · henüz plana girmedi
                </p>
                {sayfa.oneri.reason && <p className="muted text-xs">Neden: {sayfa.oneri.reason}</p>}
                {sayfa.oneri.kaynak !== "yarin" && (
                  <p className="muted text-sm">
                    {sayfa.oneri.kaynak === "kuyruk" ? "Kabul et yalnızca bu bloğu ekler." : "Kabul et kayan işlerin tüm yeni yerlerini birlikte uygular."}
                  </p>
                )}
                <button className="btn-primary min-h-11 w-full" disabled={isleniyor} onClick={() => kabulEt(sayfa.oneri)}>
                  <Check size={16} /> Kabul et
                </button>
                <button className="btn-ghost min-h-11 w-full" onClick={() => zamanAc("tasi", undefined, sayfa.oneri)}>
                  <Move size={16} /> Taşı
                </button>
                {sayfa.oneri.kaynak !== "yarin" && (
                  <button className="btn-ghost min-h-11 w-full" disabled={isleniyor} onClick={hepsiniGuncelle}>
                    <Sparkles size={16} /> Planı güncelle (hepsi)
                  </button>
                )}
              </>
            )}
            {sayfa.tur === "blok" && (
              <>
                <p className="font-semibold">{sayfa.row.title}</p>
                <button className="btn-ghost min-h-11 w-full" onClick={() => zamanAc("tasi", sayfa.row)}>
                  <Move size={16} /> Taşı
                </button>
                <button className="btn-ghost min-h-11 w-full" onClick={() => zamanAc("sure", sayfa.row)}>
                  <Timer size={16} /> Süre değiştir
                </button>
                <button className="btn-ghost min-h-11 w-full text-red-600" disabled={isleniyor} onClick={() => blokSil(sayfa.row)}>
                  <Trash2 size={16} /> Sil
                </button>
                <button className="btn-ghost min-h-11 w-full" onClick={() => { const r = sayfa.row; setSayfa(null); setModal({ event: r }); }}>
                  Ayrıntılar
                </button>
              </>
            )}
            {(sayfa.tur === "tasi" || sayfa.tur === "sure") && (
              <>
                <p className="font-semibold">{sayfa.tur === "tasi" ? "Taşı" : "Süre değiştir"}</p>
                <label className="block text-sm">
                  Başlangıç
                  <input type="datetime-local" className="input mt-1 min-h-11 w-full" value={alan.a} step={300} onChange={(e) => setAlan({ ...alan, a: e.target.value })} />
                </label>
                <label className="block text-sm">
                  Bitiş
                  <input type="datetime-local" className="input mt-1 min-h-11 w-full" value={alan.b} step={300} onChange={(e) => setAlan({ ...alan, b: e.target.value })} />
                </label>
                <button className="btn-primary min-h-11 w-full" disabled={isleniyor} onClick={zamanUygula}>
                  Uygula
                </button>
              </>
            )}
            <button className="btn-ghost min-h-11 w-full" onClick={() => setSayfa(null)}>
              Kapat
            </button>
          </div>
        </div>
      )}

      <EventModal open={!!modal} onClose={() => setModal(null)} event={modal?.event} draft={modal?.draft} onSaved={refetch} />
    </div>
  );
}
