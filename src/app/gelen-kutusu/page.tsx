"use client";

import { Archive, CalendarClock, Check, Clock, Flag, Inbox, Timer, User, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { emitChanged, onChanged, toast } from "@/components/toast";
import { api, relDay, useApi } from "@/lib/client";
import { onPending, pendingCount } from "@/lib/capture";
import type { InboxItem } from "@/lib/inbox";
import { parseTask, type ParsedTask } from "@/lib/parse";
import { PRIORITY_LABEL, type Project, type Task, type TimePref } from "@/lib/types";
import type { User as UserT } from "@/lib/users";

const PREF: Record<string, string> = { sabah: "Sabah", ogle: "Öğle", aksam: "Akşam" };
const SOURCE_NAME: Record<string, string> = { gmail: "Gmail", drive: "Google Drive", slack: "Slack" };
const tr = (s: string) => s.toLocaleLowerCase("tr");

function prefOf(p: ParsedTask): TimePref | null {
  if (p.timePref) return p.timePref;
  if (!p.time) return null;
  const h = Number(p.time.slice(0, 2));
  return h < 12 ? "sabah" : h < 17 ? "ogle" : "aksam";
}

export default function InboxPage() {
  const items = useApi<InboxItem[]>("/api/inbox");
  const who = useApi<{ me: string; users: UserT[] }>("/api/kullanicilar");
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState(0);

  useEffect(() => onChanged(items.reload));
  useEffect(() => {
    setPending(pendingCount());
    return onPending(() => setPending(pendingCount()));
  }, []);

  const done = async (id: string) => {
    await api(`/api/inbox/${id}`, { method: "DELETE" });
    items.setData((d) => d?.filter((x) => x.id !== id));
    emitChanged();
  };

  const toTask = async (it: InboxItem) => {
    setBusy(it.id);
    try {
      const p = parseTask(it.text);
      let assignee: string | null = null;
      if (p.assignee === "ikimiz") assignee = "ikimiz";
      else if (p.assignee) {
        const u = who.data?.users.find((x) => tr(x.display_name) === tr(p.assignee!) || tr(x.username) === tr(p.assignee!));
        assignee = u?.id ?? null;
      }
      let projectId: string | null = null;
      if (p.project) {
        const projects = await api<Project[]>("/api/projects");
        projectId =
          projects.find((x) => tr(x.name) === tr(p.project!))?.id ??
          (await api<Project>("/api/projects", { body: { name: p.project, color: "#6366f1" } })).id;
      }
      const task = await api<Task>("/api/tasks", {
        body: {
          title: p.title || it.text,
          due: p.due,
          priority: p.priority ?? 4,
          duration_min: p.duration ?? 30,
          project_id: projectId,
          repeat: p.repeat,
          time_pref: prefOf(p),
          energy: p.energy,
          assignee,
        },
      });
      await done(it.id);
      toast(`"${task.title}" göreve çevrildi`, "success");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const archive = async (it: InboxItem) => {
    setBusy(it.id);
    try {
      await done(it.id);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const list = items.data ?? [];
  const chip = "chip bg-gray-100 dark:bg-white/10";
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-1 flex items-center gap-2 text-2xl font-extrabold tracking-tight">
        <Inbox size={24} aria-hidden /> Gelen kutusu
      </h1>
      <p className="muted mb-5 text-sm">Yakaladığın her şey önce buraya düşer. Tek dokunuşla göreve çevir ya da arşivle.</p>
      {pending > 0 && (
        <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          {pending} not bağlantı gelince gönderilecek.
        </p>
      )}
      {!items.loading && list.length === 0 && (
        <div className="panel rounded-2xl border p-8 text-center">
          <p className="font-semibold">Gelen kutusu boş</p>
          <p className="muted mt-1 text-sm">Aklına bir şey gelince N tuşuna ya da + düğmesine bas.</p>
        </div>
      )}
      <ul className="space-y-3">
        {list.map((it) => {
          const p = parseTask(it.text);
          const confident = Boolean(p.due || p.duration);
          return (
            <li key={it.id} className="panel rounded-2xl border p-4">
              <p className="font-medium">{it.text}</p>
              {it.url && /^https:\/\//.test(it.url) && (
                <a href={it.url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs underline muted">
                  Kaynağı aç ({SOURCE_NAME[it.source] ?? it.source})
                </a>
              )}
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                {p.due && <span className="chip bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-100"><CalendarClock size={12} aria-hidden /> {relDay(p.due)}</span>}
                {(p.time || p.timePref) && <span className={chip}><Clock size={12} aria-hidden /> {p.time ?? PREF[p.timePref!]}</span>}
                {p.duration && <span className={chip}><Timer size={12} aria-hidden /> {p.duration} dk</span>}
                {p.priority && <span className="chip bg-red-50 text-red-700 dark:bg-red-500/15"><Flag size={12} aria-hidden /> {PRIORITY_LABEL[p.priority]}</span>}
                {p.assignee && <span className={chip}><User size={12} aria-hidden /> {p.assignee}</span>}
                {p.energy && <span className={chip}><Zap size={12} aria-hidden /> {p.energy === "derin" ? "Derin iş" : "Hafif iş"}</span>}
                {p.project && <span className={chip}># {p.project}</span>}
                <span className="muted ml-auto self-center">
                  {new Date(it.created_at).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
              <div className="mt-3 flex gap-2">
                <button className={confident ? "btn-primary" : "btn-ghost"} disabled={busy === it.id} onClick={() => toTask(it)}>
                  <Check size={16} /> Görev yap
                </button>
                <button className="btn-ghost" disabled={busy === it.id} onClick={() => archive(it)}>
                  <Archive size={16} /> Arşivle
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
