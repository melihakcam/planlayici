"use client";

import { CalendarClock, Check, Flame } from "lucide-react";
import Link from "next/link";
import BriefCard from "@/components/BriefCard";
import CapacityCard from "@/components/CapacityCard";
import CoachCard from "@/components/CoachCard";
import PostponedCard from "@/components/PostponedCard";
import QuickAdd from "@/components/QuickAdd";
import TaskItem from "@/components/TaskItem";
import { AnimatePresence, ListItem } from "@/components/motion";
import { addDays, relDay, ymd } from "@/lib/client";
import type { Habit, ProjectStats, Task } from "@/lib/types";

type Props = {
  today: string;
  tasks: Task[];
  todayTasks: Task[];
  projects: ProjectStats[];
  habits: Habit[];
  onTaskAdded: () => void;
  onToggle: (t: Task) => void;
  onHabit: (h: Habit) => void;
};

/** Bugün ekranının katlanan bölümü: görevler, alışkanlıklar ve ayrıntılar. */
export default function Ayrintilar({ today, tasks, todayTasks, projects, habits, onTaskAdded, onToggle, onHabit }: Props) {
  return (
    <div className="mt-4 space-y-4">
        <BriefCard />
        <CapacityCard offset={0} />
        <CoachCard max={2} compact />
        <PostponedCard />

        <section className="card">
          <h2 className="mb-3 font-semibold">Bugünkü görevler</h2>
          <QuickAdd projects={projects} defaults={{ due: today }} onAdded={onTaskAdded} placeholder="Bugün için görev ekle…" />
          <div className="mt-3 space-y-0.5">
            {todayTasks.length === 0 && <p className="muted py-4 text-center text-sm">Bugün için görev yok.</p>}
            <AnimatePresence initial={false}>
              {todayTasks.map((t) => (
                <ListItem key={t.id}>
                  <TaskItem task={t} project={projects.find((p) => p.id === t.project_id)} onToggle={() => onToggle(t)} />
                </ListItem>
              ))}
            </AnimatePresence>
          </div>
        </section>

        <section className="card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Alışkanlıklar</h2>
            <Link href="/aliskanliklar" className="inline-flex min-h-11 items-center text-sm text-brand-600 hover:underline">
              Yönet
            </Link>
          </div>
          {habits.length === 0 && <p className="muted py-2 text-sm">Bugün için alışkanlık yok.</p>}
          <div className="space-y-2">
            {habits.map((h) => {
              const c = h.logs[today] ?? 0;
              const ok = c >= h.target;
              return (
                <button key={h.id} onClick={() => onHabit(h)} className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-theme p-2 text-left">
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

        <Upcoming projects={projects} tasks={tasks} today={today} />
    </div>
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
