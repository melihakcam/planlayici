"use client";

import { Archive, CalendarClock, CalendarPlus, Check, Clock, ExternalLink, Flag, Inbox, Timer, User, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyInbox } from "@/components/Illustrations";
import Modal from "@/components/Modal";
import { AnimatePresence, m } from "@/components/motion";
import { emitChanged, onChanged, toast } from "@/components/toast";
import { api, relDay, useApi } from "@/lib/client";
import { onPending, pendingCount } from "@/lib/capture";
import type { InboxItem } from "@/lib/inbox";
import { suggest } from "@/lib/oneri";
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

type Editor = {
  id: string;
  mode: "task" | "event";
  title: string;
  due: string;
  date: string;
  time: string;
  duration: number;
};

export default function InboxPage() {
  const items = useApi<InboxItem[]>("/api/inbox");
  const who = useApi<{ me: string; users: UserT[] }>("/api/kullanicilar");
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [form, setForm] = useState<Editor | null>(null);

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

  const createTaskFrom = async (it: InboxItem, title: string, due: string) => {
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
          title: title.trim() || p.title || it.text,
          due: due || null,
          priority: p.priority ?? 4,
          duration_min: p.duration ?? 30,
          project_id: projectId,
          repeat: p.repeat,
          time_pref: prefOf(p),
          energy: p.energy,
          assignee,
          auto_queue: 1,
        },
      });
      await done(it.id);
      toast(`"${task.title}" göreve eklendi`, "success");
      setForm(null);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const createEventFrom = async (it: InboxItem, title: string, date: string, time: string, duration: number) => {
    if (!date || !time) return toast("Tarih ve başlangıç saati gerekli", "error");
    const start = new Date(`${date}T${time}:00`);
    if (Number.isNaN(start.getTime())) return toast("Geçersiz tarih", "error");
    const end = new Date(start.getTime() + Math.max(5, duration) * 60_000);
    setBusy(it.id);
    try {
      await api("/api/events", {
        body: { title: title.trim() || it.text, description: it.url ?? "", start: start.toISOString(), end: end.toISOString() },
      });
      await done(it.id);
      toast(`"${title.trim() || it.text}" takvime eklendi`, "success");
      setForm(null);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  const openTask = (it: InboxItem) => {
    const p = parseTask(it.text);
    const sg = suggest(it.text, it.info);
    setForm({ id: it.id, mode: "task", title: sg?.title ?? p.title ?? it.text, due: sg?.date ?? p.due ?? "", date: "", time: "", duration: 60 });
  };

  const openEvent = (it: InboxItem) => {
    const p = parseTask(it.text);
    const sg = suggest(it.text, it.info);
    setForm({
      id: it.id,
      mode: "event",
      title: sg?.title ?? p.title ?? it.text,
      due: "",
      date: sg?.date ?? p.due ?? "",
      time: sg?.time ?? p.time ?? "",
      duration: sg?.durationMin ?? p.duration ?? 60,
    });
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
  const editingItem = form ? list.find((x) => x.id === form.id) : undefined;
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
          <EmptyInbox className="mx-auto mb-3 h-28 w-auto" />
          <p className="font-semibold">Gelen kutusu boş</p>
          <p className="muted mt-1 text-sm">Aklına bir şey gelince N tuşuna ya da + düğmesine bas.</p>
        </div>
      )}
      <ul className="space-y-3">
        <AnimatePresence initial={false}>
        {list.map((it) => {
          const p = parseTask(it.text);
          return (
            <m.li
              key={it.id}
              initial={false}
              exit={{ opacity: 0, x: 40, transition: { duration: 0.18 } }}
              className="panel rise-in rounded-2xl border p-4"
            >
              <p className="font-medium">{it.text}</p>
              {it.url && /^https?:\/\//.test(it.url) && (
                <a href={it.url} target="_blank" rel="noopener noreferrer" className="muted mt-0.5 flex items-center gap-1 break-all text-xs underline">
                  <ExternalLink size={12} aria-hidden /> {SOURCE_NAME[it.source] ? `Kaynağı aç (${SOURCE_NAME[it.source]})` : it.info?.host || it.url}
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
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button className="btn-primary min-w-0" disabled={busy === it.id} onClick={() => openTask(it)}>
                  <Check size={16} className="shrink-0" aria-hidden /> Göreve ekle
                </button>
                <button className="btn-ghost min-w-0" disabled={busy === it.id} onClick={() => openEvent(it)}>
                  <CalendarPlus size={16} className="shrink-0" aria-hidden /> Takvime ekle
                </button>
              </div>
              <button className="btn-ghost mt-2 w-full" disabled={busy === it.id} onClick={() => archive(it)}>
                <Archive size={16} aria-hidden /> Arşivle
              </button>
            </m.li>
          );
        })}
        </AnimatePresence>
      </ul>

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.mode === "event" ? "Takvime ekle" : "Göreve ekle"}>
        {form && editingItem && (
          <div className="space-y-3">
            <label className="block">
              <span className="label">Başlık</span>
              <input className="input" autoFocus value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </label>
            {form.mode === "task" ? (
              <label className="block">
                <span className="label">Son gün (isteğe bağlı)</span>
                <input type="date" className="input" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} />
              </label>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="label">Tarih</span>
                    <input type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
                  </label>
                  <label className="block">
                    <span className="label">Başlangıç saati</span>
                    <input type="time" className="input" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />
                  </label>
                </div>
                <label className="block">
                  <span className="label">Süre (dakika)</span>
                  <input
                    type="number"
                    className="input"
                    min={5}
                    max={480}
                    value={form.duration}
                    onChange={(e) => setForm({ ...form, duration: Math.min(480, Math.max(5, Number(e.target.value) || 5)) })}
                  />
                </label>
              </>
            )}
            <div className="flex justify-end">
              <button
                className="btn-primary"
                disabled={busy === form.id}
                onClick={() =>
                  form.mode === "task"
                    ? createTaskFrom(editingItem, form.title, form.due)
                    : createEventFrom(editingItem, form.title, form.date, form.time, form.duration)
                }
              >
                {form.mode === "task" ? "Göreve ekle" : "Takvime ekle"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
