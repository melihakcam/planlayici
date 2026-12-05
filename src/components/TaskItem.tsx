"use client";

import { CalendarClock, Clock, Flag, Layers, Repeat, Star } from "lucide-react";
import { fmtMinutes, fmtTime, relDay, ymd } from "@/lib/client";
import { PRIORITY_COLOR, PRIORITY_LABEL, type Project, type Task } from "@/lib/types";
import { taskCelebrate } from "@/lib/kutlama";
import { useRef, useState } from "react";
import { StrikeText, TaskCheck } from "./rare/task-list";
import { emitChanged, toast as notify } from "./toast";

export default function TaskItem({
  task,
  project,
  onToggle,
  onClick,
  subCount,
  assigneeLabel,
}: {
  task: Task;
  project?: Project;
  onToggle: () => void | Promise<void>;
  onClick?: () => void;
  subCount?: { done: number; total: number };
  /** Ortak projelerde işin kime ait olduğu ("Esma", "İkimiz"…) */
  assigneeLabel?: string;
}) {
  const done = task.status === "done";
  const today = ymd(new Date());
  const overdue = !done && task.due && task.due < today;
  const isTop = task.top_date === today;

  const box = useRef<HTMLSpanElement>(null);
  const [ticking, setTicking] = useState(false);
  const checked = done || ticking;
  const toggle = async () => {
    if (ticking) return;
    if (!done) {
      setTicking(true);
      taskCelebrate(box.current);
      // Satır listeden kalkmadan önce tik ve çizgi görünsün
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) await new Promise((r) => setTimeout(r, 450));
    }
    try {
      await onToggle();
      emitChanged();
    } catch (e) {
      notify((e as Error).message || "Görev güncellenemedi", "error");
    } finally {
      setTicking(false);
    }
  };

  return (
    <div
      className={`group flex items-start gap-2 rounded-xl px-1 py-1 transition duration-150 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] ${onClick ? "cursor-pointer" : ""}`}
      onClick={onClick}
    >
      <button
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full"
        aria-label={done ? `"${task.title}" tamamlanmadı olarak işaretle` : `"${task.title}" tamamla`}
        aria-pressed={done}
      >
        <span ref={box} className="grid h-6 w-6 place-items-center transition duration-150 group-hover:scale-105">
          <TaskCheck filled={checked} color={PRIORITY_COLOR[task.priority]} />
        </span>
      </button>
      <div className="min-w-0 flex-1 py-2.5">
        <p className={`flex items-center gap-1.5 text-sm font-medium ${checked ? "muted" : ""}`}>
          {isTop && !done && <Star size={14} className="shrink-0 text-streak-600" fill="currentColor" aria-label="Günün en önemli işi" />}
          <StrikeText struck={checked}>{task.title}</StrikeText>
        </p>
        <div className="muted mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {task.due && (
            <span className={overdue ? "font-semibold text-red-600 dark:text-red-400" : ""}>
              <CalendarClock size={12} className="mr-1 inline" aria-hidden />
              {overdue ? "Gecikti · " : ""}
              {relDay(task.due)}
            </span>
          )}
          {task.event_start && !done && (
            <span className="font-medium text-brand-600 dark:text-brand-500">
              <Clock size={12} className="mr-1 inline" aria-hidden />
              {task.event_all_day ? relDay(task.event_start) : `${relDay(ymd(new Date(task.event_start)))} ${fmtTime(task.event_start)}`}
            </span>
          )}
          <span>{fmtMinutes(task.duration_min)}</span>
          {task.chunk_min ? (
            <span title={`${task.chunk_min} dakikalık parçalara bölünür`}>
              <Layers size={12} className="mr-1 inline" aria-hidden />
              {task.chunk_min} dk parça
            </span>
          ) : null}
          {task.repeat && <Repeat size={12} aria-label="Tekrarlayan" />}
          {task.priority < 4 && (
            <span style={{ color: PRIORITY_COLOR[task.priority] }} className="font-medium">
              <Flag size={12} className="mr-0.5 inline" aria-hidden />
              {PRIORITY_LABEL[task.priority]}
            </span>
          )}
          {subCount && subCount.total > 0 && (
            <span>
              {subCount.done}/{subCount.total} alt görev
            </span>
          )}
          {assigneeLabel && (
            <span className="chip bg-violet-500/15 text-violet-700 dark:text-violet-300" title="Kimin işi">
              {assigneeLabel}
            </span>
          )}
          {project && (
            <span className="chip" style={{ background: `${project.color}1f`, color: project.color }}>
              {project.name}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
