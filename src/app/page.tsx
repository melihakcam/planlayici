"use client";

import { CalendarClock, Check, Flame, Star } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import BlockOutcome, { type OutcomeKey } from "@/components/BlockOutcome";
import BriefCard from "@/components/BriefCard";
import CapacityCard from "@/components/CapacityCard";
import CoachCard from "@/components/CoachCard";
import GunSonu from "@/components/GunSonu";
import EventModal, { type EventDraft } from "@/components/EventModal";
import GuneBasla from "@/components/GuneBasla";
import KaydirCard from "@/components/KaydirCard";
import UndoCard from "@/components/UndoCard";
import PostponedCard from "@/components/PostponedCard";
import ReplanCard from "@/components/ReplanCard";
import QuickAdd from "@/components/QuickAdd";
import TaskItem from "@/components/TaskItem";
import PlanKuyrugu, { type Bosluk, type Kuyruk } from "@/components/PlanKuyrugu";
import Bento from "@/components/yeni/Bento";
import GunHalkasi from "@/components/yeni/GunHalkasi";
import RiskRozeti, { type RiskSeviyesi } from "@/components/yeni/RiskRozeti";
import ZamanNehri, { type NehirOgesi } from "@/components/yeni/ZamanNehri";
import type { BlokTuru } from "@/components/yeni/zaman";
import { isWorkTitle } from "@/lib/engine/place";
import type { CapacityResult } from "@/lib/engine/capacity";
import type { SeriDurumu } from "@/lib/seri";
import { AnimatePresence, ListItem } from "@/components/motion";
import { celebrateOncePerDay } from "@/lib/kutlama";
import type { Progress } from "@/lib/progress";
import { emitChanged, onChanged, toast } from "@/components/toast";
import { addDays, api, fmtMinutes, fmtTime, relDay, useApi, ymd } from "@/lib/client";
import { eventColor, type EventRow, type Habit, type ProjectStats, type Task } from "@/lib/types";

/**
 * Sayfa saate bağlı (selamlama, tarih): derleme anındaki çıktı tarayıcıdakiyle tutmayınca React kök etiketi yeniden
 * kuruyor ve koyu tema sınıfı siliniyordu. Bu yüzden içerik yalnızca tarayıcıda çizilir.
 */
export default function Page() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? <TodayPage /> : <div className="mx-auto max-w-6xl"><div className="skeleton h-64" aria-busy="true" aria-label="Yükleniyor" /></div>;
}

function TodayPage() {
  const today = ymd(new Date());
  const dayStart = new Date(`${today}T00:00:00`);
  const range = `start=${dayStart.toISOString()}&end=${addDays(dayStart, 1).toISOString()}`;
  const events = useApi<EventRow[]>(`/api/events?${range}`);
  const tasks = useApi<Task[]>("/api/tasks");
  const projects = useApi<ProjectStats[]>("/api/projects");
  const status = useApi<{ plannedAt: string | null; missed: number }>("/api/plan?status=1");
  const progress = useApi<Progress>("/api/progress");
  const habits = useApi<Habit[]>("/api/habits");
  const free = useApi<{ start: number; end: number }[]>("/api/schedule");
  const sabit = useApi<{ sabit: { start: number; end: number; tur: BlokTuru; baslik: string }[]; enerji: number[] }>("/api/bugun");
  const kuyruk = useApi<Kuyruk>("/api/kuyruk");
  const bosluk = useApi<{ gap: Bosluk }>("/api/bosluk");
  const kapasite = useApi<{ capacity: CapacityResult }>("/api/kapasite?offset=0");
  const inbox = useApi<unknown[]>("/api/inbox");
  const seri = useApi<SeriDurumu>("/api/seri");
  const outcomes = useApi<{ event_id: string; outcome: OutcomeKey }[]>(`/api/blok?from=${dayStart.getTime() - 6 * 3_600_000}&to=${addDays(dayStart, 1).getTime() + 6 * 3_600_000}`);
  const [modal, setModal] = useState<{ event?: EventRow | null; draft?: EventDraft | null } | null>(null);
  const [now, setNow] = useState(Date.now());

  const reloadAll = () => {
    events.reload();
    tasks.reload();
    habits.reload();
    free.reload();
    status.reload();
    projects.reload();
    progress.reload();
    outcomes.reload();
    sabit.reload();
    kuyruk.reload();
    bosluk.reload();
    kapasite.reload();
    inbox.reload();
    seri.reload();
  };
  useEffect(() => onChanged(reloadAll));

  // Kutlama: günün en önemli işleri tamam ya da günlük hedef doldu (yalnızca bu oturumda ulaşıldığında, günde bir kez)
  const topTasks = (tasks.data ?? []).filter((t) => t.top_date === today && !t.parent_id);
  const allTopDone = topTasks.length > 0 && topTasks.every((t) => t.status === "done");
  const goalReached = (progress.data?.today.score ?? 0) >= 1;
  const prevDone = useRef<{ top: boolean; goal: boolean } | null>(null);
  useEffect(() => {
    if (!tasks.data || !progress.data) return;
    const prev = prevDone.current;
    prevDone.current = { top: allTopDone, goal: goalReached };
    if (!prev) return; // ilk yükleme: zaten tamamsa kutlama yok
    if (allTopDone && !prev.top && celebrateOncePerDay("top", today)) toast("Günün en önemli işleri bitti. Harika gidiyorsun!", "success");
    else if (goalReached && !prev.goal && celebrateOncePerDay("hedef", today)) toast("Günlük hedefine ulaştın!", "success");
  }, [allTopDone, goalReached, tasks.data, progress.data, today]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const todayTasks = useMemo(
    () =>
      (tasks.data ?? []).filter(
        (t) =>
          !t.parent_id &&
          ((t.status === "todo" &&
            ((t.due && t.due <= today) ||
              t.planned_date === today ||
              t.top_date === today ||
              (t.event_start && ymd(new Date(t.event_start)) === today))) ||
            (t.status === "done" && t.completed_at && ymd(new Date(t.completed_at)) === today)),
      ),
    [tasks.data, today],
  );
  const freeMin = Math.round((free.data ?? []).reduce((a, s) => a + (s.end - s.start), 0) / 60_000);
  const allDay = (events.data ?? []).filter((e) => e.all_day);
  const timed = (events.data ?? []).filter((e) => !e.all_day);
  const outcomeOf = useMemo(() => new Map((outcomes.data ?? []).map((o) => [o.event_id, o.outcome])), [outcomes.data]);
  const taskDone = useMemo(() => new Set((tasks.data ?? []).filter((t) => t.status === "done").map((t) => t.id)), [tasks.data]);
  const todaysHabits = (habits.data ?? []).filter((h) => h.days.includes(String(new Date().getDay())));

  const turu = (e: EventRow): BlokTuru => {
    const t = e.task_id ? tasks.data?.find((x) => x.id === e.task_id) : undefined;
    if (t) return t.due && t.due <= addYmd(today, 1) ? "songun" : t.energy === "derin" ? "derin" : "is";
    if (e.calendar_id === "local:okul" || e.calendar_id === "local:kurs") return "ders";
    return isWorkTitle(e.title) ? "vardiya" : "is";
  };
  const blocks = [
    ...timed.map((e) => ({ id: e.id, baslangic: new Date(e.start_ms), bitis: new Date(e.end_ms), tur: turu(e), baslik: e.title, sabit: !e.task_id })),
    // Takvimde zaten duran ders ikinci kez çizilmez
    ...(sabit.data?.sabit ?? [])
      .filter((x) => !timed.some((e) => e.start_ms === x.start && e.end_ms === x.end))
      .map((x) => ({ id: `sabit:${x.tur}:${x.start}`, baslangic: new Date(x.start), bitis: new Date(x.end), tur: x.tur, baslik: x.baslik, sabit: true })),
  ];
  const gap = bosluk.data?.gap;
  const nehir: NehirOgesi[] = [
    ...blocks.filter((b) => b.tur !== "uyku").map((b) => ({ ...b, alt: `${fmtTime(b.baslangic)}–${fmtTime(b.bitis)}` })),
    ...(gap
      ? [{ id: "bosluk", baslangic: new Date(gap.start), bitis: new Date(gap.start + gap.dakika * 60_000), tur: "is" as const, baslik: `${gap.dakika} dk boşluk`, alt: gap.items[0].title, oneri: true }]
      : []),
  ];
  const current = blocks.find((b) => b.tur !== "uyku" && b.baslangic.getTime() <= now && b.bitis.getTime() > now);
  const next = blocks.filter((b) => b.tur !== "uyku" && b.baslangic.getTime() > now).sort((a, b) => a.baslangic.getTime() - b.baslangic.getTime())[0];
  const currentEvent = timed.find((e) => e.id === current?.id);
  const open = (id: string) => {
    const e = timed.find((x) => x.id === id);
    if (e) setModal({ event: e });
  };
  const risky = kuyruk.data?.unplanned.filter((u) => u.risk) ?? [];
  const level: RiskSeviyesi = risky.length ? "yetismez" : kapasite.data && kapasite.data.capacity.level !== "ok" ? "sikisik" : "rahat";
  const riskText = risky.length
    ? `${risky[0].title}: ${risky[0].reason}`
    : (kapasite.data?.capacity.messages[0] ?? `${fmtMinutes(freeMin)} boş zamanın var`);
  const unanswered = timed.filter((e) => e.task_id && e.end_ms < now && !taskDone.has(e.task_id) && !outcomeOf.get(e.id));
  const hour = new Date(now).getHours();
  const selam = hour < 6 ? "İyi geceler" : hour < 12 ? "Günaydın" : hour < 18 ? "İyi günler" : "İyi akşamlar";
  const streak = Math.max(seri.data?.plan.current ?? 0, seri.data?.close.current ?? 0);

  const toggleTask = async (t: Task) => {
    await api(`/api/tasks/${t.id}`, { method: "PATCH", body: { status: t.status === "done" ? "todo" : "done" } });
    tasks.reload();
  };

  const logHabit = async (h: Habit) => {
    const cur = h.logs[today] ?? 0;
    const next = cur >= h.target ? 0 : cur + 1;
    await api(`/api/habits/${h.id}`, { body: { date: today, count: next } });
    habits.reload();
    emitChanged();
  };

  const newEvent = () => {
    const s = new Date(Math.ceil(Date.now() / 1_800_000) * 1_800_000);
    setModal({ draft: { start: s, end: new Date(s.getTime() + 3_600_000), allDay: false } });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="muted text-sm">{new Date(now).toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="text-2xl font-extrabold tracking-tight">{selam}</h1>
        </div>
        <button className="btn-ghost min-h-11" onClick={newEvent}>
          Etkinlik
        </button>
      </header>

      {(inbox.data?.length ?? 0) > 0 && (
        <Link href="/gelen-kutusu" className="card flex min-h-11 items-center justify-between py-2 text-sm font-medium">
          <span>Gelen: {inbox.data!.length}</span>
          <span aria-hidden>→</span>
        </Link>
      )}

      <div className="aurora seffaf space-y-3">
        <RiskRozeti seviye={level} metin={riskText} />
        <GunHalkasi
          bloklar={blocks}
          simdi={new Date(now)}
          aktif={current ? { baslik: current.baslik, bitis: current.bitis } : undefined}
          onSec={open}
        />
        <Bento
          ogeler={[
            { id: "odak", etiket: "Odak", deger: `${progress.data?.today.focusMinutes ?? 0} / ${progress.data?.today.focusGoal ?? 0} dk` },
            { id: "seri", etiket: "Seri", deger: `🔥 ${streak} gün` },
            { id: "siradaki", etiket: next ? `Sıradaki · ${fmtTime(next.baslangic)}` : "Sıradaki", deger: next?.baslik ?? "Başka iş yok", genis: true },
          ]}
        />
      </div>

      {currentEvent?.task_id ? (
        <Link href={`/odak?task=${currentEvent.task_id}`} className="btn-primary min-h-12 w-full justify-center text-base">
          Odaklanmaya başla
        </Link>
      ) : (
        !status.data?.plannedAt &&
        hour < 20 && (
          <Link href="/planla" className="btn-primary min-h-12 w-full justify-center text-base">
            Günü planla
          </Link>
        )
      )}

      <GuneBasla />
      <UndoCard />
      <KaydirCard />
      <ReplanCard missed={status.data?.missed ?? 0} />
      <PlanKuyrugu kuyruk={kuyruk.data} bosluk={gap} onDone={reloadAll} />

      {unanswered.length > 0 && (
        <section className="card space-y-2" aria-label="Biten bloklar">
          <h2 className="font-semibold">Bitti mi?</h2>
          {unanswered.slice(-3).map((e) => (
            <div key={e.id}>
              <p className="text-sm">{e.title}</p>
              <BlockOutcome eventId={e.id} blockMin={Math.round((e.end_ms - e.start_ms) / 60_000)} outcome={outcomeOf.get(e.id)} />
            </div>
          ))}
        </section>
      )}

      {allDay.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {allDay.map((e) => (
            <button key={e.id} onClick={() => setModal({ event: e })} className="chip min-h-11 px-3 text-white" style={{ background: eventColor(e) }}>
              {e.title}
            </button>
          ))}
        </div>
      )}

      <div className="aurora seffaf">
        <ZamanNehri ogeler={nehir} simdi={new Date(now)} enerji={sabit.data?.enerji} onSec={open} />
      </div>

      <TopThree tasks={tasks.data ?? []} today={today} onToggle={toggleTask} />
      <GunSonu />

      <details className="space-y-4">
        <summary className="card flex min-h-11 cursor-pointer items-center font-semibold">Görevler, alışkanlıklar ve ayrıntılar</summary>
        <BriefCard />
        <CapacityCard offset={0} />
        <CoachCard max={2} compact />
        <PostponedCard />

        <section className="card">
          <h2 className="mb-3 font-semibold">Bugünkü görevler</h2>
          <QuickAdd projects={projects.data ?? []} defaults={{ due: today }} onAdded={tasks.reload} placeholder="Bugün için görev ekle…" />
          <div className="mt-3 space-y-0.5">
            {todayTasks.length === 0 && <p className="muted py-4 text-center text-sm">Bugün için görev yok.</p>}
            <AnimatePresence initial={false}>
              {todayTasks.map((t) => (
                <ListItem key={t.id}>
                  <TaskItem task={t} project={projects.data?.find((p) => p.id === t.project_id)} onToggle={() => toggleTask(t)} />
                </ListItem>
              ))}
            </AnimatePresence>
          </div>
        </section>

        <section className="card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Alışkanlıklar</h2>
            <Link href="/aliskanliklar" className="text-sm text-brand-600 hover:underline">
              Yönet
            </Link>
          </div>
          {todaysHabits.length === 0 && <p className="muted py-2 text-sm">Bugün için alışkanlık yok.</p>}
          <div className="space-y-2">
            {todaysHabits.map((h) => {
              const c = h.logs[today] ?? 0;
              const ok = c >= h.target;
              return (
                <button key={h.id} onClick={() => logHabit(h)} className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-theme p-2 text-left">
                  <span className="text-xl">{h.icon}</span>
                  <span className="flex-1 text-sm font-medium">{h.name}</span>
                  {h.target > 1 && (
                    <span className="muted text-xs">
                      {c}/{h.target}
                    </span>
                  )}
                  {h.streak > 0 && (
                    <span className="flex items-center gap-0.5 text-xs font-semibold text-streak-600 dark:text-streak-500" aria-label={`${h.streak} günlük seri`}>
                      <Flame size={13} fill="currentColor" />
                      {h.streak}
                    </span>
                  )}
                  <span className="grid h-7 w-7 place-items-center rounded-full border-2" style={{ borderColor: h.color, background: ok ? h.color : undefined }}>
                    {ok && <Check size={14} className="text-white" strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <Upcoming projects={projects.data ?? []} tasks={tasks.data ?? []} today={today} />
      </details>

      <EventModal open={!!modal} onClose={() => setModal(null)} event={modal?.event} draft={modal?.draft} onSaved={reloadAll} />
    </div>
  );
}

const addYmd = (d: string, n: number) => ymd(addDays(new Date(`${d}T00:00:00`), n));

/** Günün en önemli 3 işi: günün başarısı bunlarla ölçülür */
function TopThree({ tasks, today, onToggle }: { tasks: Task[]; today: string; onToggle: (t: Task) => void }) {
  const top = tasks.filter((t) => t.top_date === today && !t.parent_id);
  const done = top.filter((t) => t.status === "done").length;
  return (
    <section className="card">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <Star size={18} className="text-streak-600" fill="currentColor" /> <span>Günün en önemli 3 işi</span>
        </h2>
        {top.length > 0 && (
          <span className="chip bg-orange-100 text-streak-600 dark:bg-orange-500/15 dark:text-streak-500">
            {done}/{top.length}
          </span>
        )}
      </div>
      {top.length === 0 ? (
        <p className="muted text-sm">
          Henüz seçilmedi.{" "}
          <Link href="/planla" className="font-semibold text-brand-600 hover:underline">
            Sabah planında seç
          </Link>
        </p>
      ) : (
        <div>
          <AnimatePresence initial={false}>
            {top.map((t) => (
              <ListItem key={t.id}>
                <TaskItem task={t} onToggle={() => onToggle(t)} />
              </ListItem>
            ))}
          </AnimatePresence>
        </div>
      )}
    </section>
  );
}

/** Yaklaşan proje teslimleri ve son tarihli işler */
function Upcoming({ projects, tasks, today }: { projects: ProjectStats[]; tasks: Task[]; today: string }) {
  const in14 = ymd(addDays(new Date(), 14));
  const in7 = ymd(addDays(new Date(), 7));
  const items = [
    ...projects
      .filter((p) => p.status === "active" && p.deadline && p.deadline >= today && p.deadline <= in14)
      .map((p) => ({ key: `p${p.id}`, date: p.deadline!, title: p.name, kind: "Proje teslimi" })),
    ...tasks
      .filter((t) => t.status === "todo" && !t.parent_id && t.due && t.due > today && t.due <= in7)
      .map((t) => ({ key: `t${t.id}`, date: t.due!, title: t.title, kind: "Son tarih" })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  if (!items.length) return null;
  return (
    <section className="card">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <CalendarClock size={18} className="text-brand-600" /> Yaklaşan teslimler
      </h2>
      <ul className="space-y-2">
        {items.slice(0, 8).map((i) => (
          <li key={i.key} className="flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0 truncate">
              {i.title}
              <span className="muted ml-1 text-xs">· {i.kind}</span>
            </span>
            <span className="shrink-0 text-xs font-medium">{relDay(i.date)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

