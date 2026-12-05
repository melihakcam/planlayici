"use client";

import { CalendarClock, Check, Flame, MapPin, Star } from "lucide-react";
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
import TodayHero from "@/components/TodayHero";
import { EmptyDay } from "@/components/Illustrations";
import { AnimatePresence, ListItem, Rise } from "@/components/motion";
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
    <div className="mx-auto max-w-6xl space-y-6">
      <TodayHero
        events={events.data ?? []}
        tasks={tasks.data ?? []}
        progress={progress.data}
        planned={Boolean(status.data?.plannedAt)}
        freeMin={freeMin}
        now={now}
        onNewEvent={newEvent}
      />

      <GuneBasla />

      {/* Otomatik modda yapılan değişiklikler: tek dokunuşla geri al */}
      <UndoCard />

      {/* Güne başla'dan sonra akşam kurulan planın uyanma saatine göre kaydırılması (Öner modu) */}
      <KaydirCard />

      <BriefCard />

      {/* Gün kaydıysa yeniden plan önerisi: onay olmadan hiçbir şey değişmez */}
      <ReplanCard missed={status.data?.missed ?? 0} />

      <CapacityCard offset={0} />

      <CoachCard max={2} compact />

      <div className="grid gap-6 lg:grid-cols-5">
        <Rise i={1} className="lg:col-span-3">
        <section className="card lift h-full">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Bugünün programı</h2>
            <Link href="/takvim" className="text-sm text-brand-600 hover:underline">
              Takvimi aç
            </Link>
          </div>
          {allDay.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {allDay.map((e) => (
                <button
                  key={e.id}
                  onClick={() => setModal({ event: e })}
                  className="chip px-3 py-1 text-white"
                  style={{ background: eventColor(e) }}
                >
                  {e.title}
                </button>
              ))}
            </div>
          )}
          {timed.length === 0 && allDay.length === 0 && (
            <div className="py-6 text-center">
              <EmptyDay />
              <p className="mt-2 text-sm font-medium">Bugün için etkinlik yok</p>
              <p className="muted text-xs">Boş bir gün: bir iş ekle ya da “Etkinlik” ile saat ayır.</p>
            </div>
          )}
          <ol className="space-y-1">
            {timed.map((e) => {
              const past = e.end_ms < now;
              const live = e.start_ms <= now && e.end_ms > now;
              const color = eventColor(e);
              return (
                <li key={e.id}>
                  <button
                    onClick={() => setModal({ event: e })}
                    className={`flex w-full items-stretch gap-3 rounded-xl p-2 text-left transition hover:bg-black/[0.03] dark:hover:bg-white/[0.04] ${past ? "opacity-50" : ""}`}
                  >
                    <div className="w-14 shrink-0 text-right text-xs">
                      <div className="font-semibold">{fmtTime(e.start)}</div>
                      <div className="muted">{fmtTime(e.end)}</div>
                    </div>
                    <div className="w-1 shrink-0 rounded-full" style={{ background: color }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {e.title}
                        {live && <span className="chip ml-2 bg-red-500 text-white">Şimdi</span>}
                        {e.task_id && <span className="chip ml-2 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-100">Görev</span>}
                      </p>
                      {e.location && (
                        <p className="muted truncate text-xs">
                          <MapPin size={11} className="mr-1 inline" />
                          {e.location}
                        </p>
                      )}
                    </div>
                  </button>
                  {e.task_id && past && !taskDone.has(e.task_id) && (
                    <div className="pb-1 pl-[4.75rem]">
                      <BlockOutcome eventId={e.id} blockMin={Math.round((e.end_ms - e.start_ms) / 60_000)} outcome={outcomeOf.get(e.id)} />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
        </Rise>

        <div className="space-y-6 lg:col-span-2">
          <Rise i={2}>
            <TopThree tasks={tasks.data ?? []} today={today} onToggle={toggleTask} />
          </Rise>
          <PostponedCard />
          <GunSonu />

          <Rise i={3}>
          <section className="card lift">
            <h2 className="mb-3 font-semibold">Bugünkü görevler</h2>
            <QuickAdd projects={projects.data ?? []} defaults={{ due: today }} onAdded={tasks.reload} placeholder="Bugün için görev ekle…" />
            <div className="mt-3 space-y-0.5">
              {todayTasks.length === 0 && <p className="muted py-4 text-center text-sm">Bugün için görev yok. Yukarıdan bir tane ekleyebilirsin.</p>}
              <AnimatePresence initial={false}>
                {todayTasks.map((t) => (
                  <ListItem key={t.id}>
                    <TaskItem task={t} project={projects.data?.find((p) => p.id === t.project_id)} onToggle={() => toggleTask(t)} />
                  </ListItem>
                ))}
              </AnimatePresence>
            </div>
            <Link href="/gorevler" className="mt-2 block text-sm text-brand-600 hover:underline">
              Tüm görevler →
            </Link>
          </section>
          </Rise>

          <Rise i={4}>
          <section className="card lift">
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
                  <button
                    key={h.id}
                    onClick={() => logHabit(h)}
                    className="flex w-full items-center gap-3 rounded-xl border border-theme p-2 text-left transition hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                  >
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
                    <span
                      className="grid h-7 w-7 place-items-center rounded-full border-2"
                      style={{ borderColor: h.color, background: ok ? h.color : undefined }}
                    >
                      {ok && <Check size={14} className="text-white" strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
          </Rise>

          <Upcoming projects={projects.data ?? []} tasks={tasks.data ?? []} today={today} />
        </div>
      </div>

      <EventModal
        open={!!modal}
        onClose={() => setModal(null)}
        event={modal?.event}
        draft={modal?.draft}
        onSaved={reloadAll}
      />
    </div>
  );
}

/** Günün en önemli 3 işi: günün başarısı bunlarla ölçülür */
function TopThree({ tasks, today, onToggle }: { tasks: Task[]; today: string; onToggle: (t: Task) => void }) {
  const top = tasks.filter((t) => t.top_date === today && !t.parent_id);
  const done = top.filter((t) => t.status === "done").length;
  return (
    <section className="card lift gradient-border">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <Star size={18} className="text-streak-600" fill="currentColor" /> <span className="text-gradient">Günün en önemli 3 işi</span>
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

