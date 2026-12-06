"use client";

import { CalendarX, ChevronDown, Inbox, ListTodo, Plus, Sparkles, Sun, Trash2, CalendarRange, CheckCircle2, CircleDashed } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import Modal from "@/components/Modal";
import OrtakBosZaman from "@/components/OrtakBosZaman";
import QuickAdd from "@/components/QuickAdd";
import TaskItem from "@/components/TaskItem";
import { AnimatePresence, ListItem } from "@/components/motion";
import { planiGuncelleIstemci } from "@/components/planGuncelle";
import { emitChanged, onChanged, toast } from "@/components/toast";
import { addDays, api, relDay, useApi, ymd } from "@/lib/client";
import { PRIORITY_COLOR, PRIORITY_LABEL, TIME_PREFS, type Project, type Task } from "@/lib/types";

// Yalnızca görev düzenleyicide gerekir
const DeleteButton = dynamic(() => import("@/components/rare/delete-button"), { ssr: false, loading: () => <span className="block h-12 w-12" /> });
const DurationPicker = dynamic(() => import("@/components/rare/duration-picker"), { ssr: false, loading: () => <span className="block h-12" /> });

type Scope = "mine" | "shared" | "all";
const SCOPES: { id: Scope; label: string }[] = [
  { id: "mine", label: "Benim" },
  { id: "shared", label: "Ortak" },
  { id: "all", label: "Hepsi" },
];
type UserInfo = { id: string; display_name: string };

type Filter = "all" | "today" | "upcoming" | "nodate" | "done" | `p:${string}`;

const FILTERS: { id: Filter; label: string; icon: typeof Inbox }[] = [
  { id: "all", label: "Tümü", icon: Inbox },
  { id: "today", label: "Bugün", icon: Sun },
  { id: "upcoming", label: "Yaklaşan 7 gün", icon: CalendarRange },
  { id: "nodate", label: "Tarihsiz", icon: CircleDashed },
  { id: "done", label: "Tamamlanan", icon: CheckCircle2 },
];

const PROJECT_COLORS = ["#6366f1", "#ec4899", "#f59e0b", "#10b981", "#06b6d4", "#ef4444", "#8b5cf6", "#64748b"];

export default function TasksPage() {
  const tasks = useApi<Task[]>("/api/tasks");
  const projects = useApi<Project[]>("/api/projects");
  const everyProject = useApi<Project[]>("/api/projects?fikirler=1");
  const who = useApi<{ me: string; users: UserInfo[] }>("/api/kullanicilar");
  const [scope, setScope] = useState<Scope>("all");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<Task | null>(null);
  const [planning, setPlanning] = useState(false);
  const [newProject, setNewProject] = useState("");

  useEffect(() => onChanged(tasks.reload));

  const today = ymd(new Date());
  const week = ymd(addDays(new Date(), 7));
  const all = tasks.data ?? [];
  const me = who.data?.me;
  const users = who.data?.users ?? [];
  const sharedIds = useMemo(() => new Set((everyProject.data ?? []).filter((p) => p.shared).map((p) => p.id)), [everyProject.data]);
  const isShared = (t: Task) => Boolean(t.project_id && sharedIds.has(t.project_id));
  /** Ortak işte kime ait: atanan kişi, "İkimiz" ya da (atanmamışsa) oluşturan */
  const ownerLabel = (t: Task) =>
    t.assignee === "ikimiz" ? "İkimiz" : users.find((u) => u.id === (t.assignee ?? t.user_id))?.display_name;
  /** Benim: ortak olmayan kendi işlerim + ortak projelerde bana (ya da ikimize) atananlar */
  const isMine = (t: Task) => !isShared(t) || t.assignee === me || t.assignee === "ikimiz" || (!t.assignee && t.user_id === me);
  const scoped = all.filter((t) => (scope === "all" ? true : scope === "shared" ? isShared(t) : isMine(t)));
  const top = scoped.filter((t) => !t.parent_id);

  const list = useMemo(() => {
    const todo = top.filter((t) => t.status === "todo");
    switch (filter) {
      case "all":
        return todo;
      case "today":
        return todo.filter((t) => t.due && t.due <= today);
      case "upcoming":
        return todo.filter((t) => t.due && t.due <= week);
      case "nodate":
        return todo.filter((t) => !t.due);
      case "done":
        return top
          .filter((t) => t.status === "done")
          .sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""));
      default:
        return todo.filter((t) => t.project_id === filter.slice(2));
    }
  }, [top, filter, today, week]);

  const groups = useMemo(() => {
    if (filter === "done") return [{ key: "Tamamlanan", items: list }];
    const map = new Map<string, Task[]>();
    for (const t of list) {
      const k = !t.due ? "Tarihsiz" : t.due < today ? "Gecikmiş" : relDay(t.due);
      map.set(k, [...(map.get(k) ?? []), t]);
    }
    return [...map.entries()].map(([key, items]) => ({ key, items }));
  }, [list, filter, today]);

  const counts = (f: Filter) => {
    const todo = top.filter((t) => t.status === "todo");
    if (f === "all") return todo.length;
    if (f === "today") return todo.filter((t) => t.due && t.due <= today).length;
    if (f === "upcoming") return todo.filter((t) => t.due && t.due <= week).length;
    if (f === "nodate") return todo.filter((t) => !t.due).length;
    if (f === "done") return null;
    return todo.filter((t) => t.project_id === f.slice(2)).length;
  };

  const subs = (id: string) => all.filter((t) => t.parent_id === id);

  const toggle = async (t: Task) => {
    try {
      await api(`/api/tasks/${t.id}`, { method: "PATCH", body: { status: t.status === "done" ? "todo" : "done" } });
      if (t.status === "todo" && t.repeat) toast("Tekrarlayan görev: bir sonraki oluşturuldu", "success");
      tasks.reload();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  // Bugün ekranındaki plan bandıyla aynı eylem: aynı uç nokta, aynı "Planı güncelledim · Geri al" bildirimi
  const planiGuncelle = async () => {
    setPlanning(true);
    await planiGuncelleIstemci(() => tasks.reload());
    setPlanning(false);
  };

  /** Seçili işleri boş zamana yerleştirir (gecikmiş işler için) */
  const planla = async (body: Record<string, unknown>) => {
    setPlanning(true);
    try {
      const r = await api<{ planned: { late: boolean }[]; unplanned: unknown[] }>("/api/schedule", { body });
      const late = r.planned.filter((p) => p.late).length;
      toast(
        `${r.planned.length} görev takvime yerleştirildi` +
          (late ? ` (${late} tanesi son tarihten sonra)` : "") +
          (r.unplanned.length ? `, ${r.unplanned.length} görev sığmadı` : ""),
        "success",
      );
      tasks.reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setPlanning(false);
    }
  };

  const addProject = async () => {
    if (!newProject.trim()) return;
    const color = PROJECT_COLORS[(projects.data?.length ?? 0) % PROJECT_COLORS.length];
    const p = await api<Project>("/api/projects", { body: { name: newProject, color } });
    setNewProject("");
    projects.reload();
    setFilter(`p:${p.id}`);
  };

  const removeProject = async (p: Project) => {
    if (!confirm(`"${p.name}" listesi silinsin mi? Görevler silinmez, listesiz kalır.`)) return;
    await api(`/api/projects/${p.id}`, { method: "DELETE" });
    if (filter === `p:${p.id}`) setFilter("all");
    projects.reload();
    tasks.reload();
  };

  const activeProject = filter.startsWith("p:") ? projects.data?.find((p) => p.id === filter.slice(2)) : undefined;
  const title = activeProject?.name ?? FILTERS.find((f) => f.id === filter)?.label ?? "Görevler";

  return (
    <div className="mx-auto max-w-3xl">
      <section className="min-w-0 space-y-3">
        <header className="flex flex-wrap items-center gap-2">
          <ListeSecici
            baslik={title}
            filter={filter}
            setFilter={setFilter}
            counts={counts}
            projects={projects.data ?? []}
            me={me}
            newProject={newProject}
            setNewProject={setNewProject}
            addProject={addProject}
            removeProject={removeProject}
          />
          <div className="flex rounded-xl border border-theme p-0.5" role="group" aria-label="Kapsam">
            {SCOPES.map((s) => (
              <button
                key={s.id}
                onClick={() => setScope(s.id)}
                aria-pressed={scope === s.id}
                className={`min-h-11 rounded-lg px-3 text-sm font-medium ${scope === s.id ? "bg-[var(--primary-soft)] text-brand-700 dark:text-brand-200" : "muted"}`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <button className="btn-primary ml-auto min-h-11" onClick={planiGuncelle} disabled={planning} title="Kaymaları uygular, bekleyen işleri yerleştirir, hedefleri dağıtır">
            <Sparkles size={16} /> {planning ? "Güncelleniyor…" : "Planı güncelle"}
          </button>
        </header>
        {filter !== "done" && (
          <div className="card">
            <QuickAdd
              projects={projects.data ?? []}
              defaults={{ due: filter === "today" ? today : null, project_id: activeProject?.id ?? null }}
              onAdded={() => {
                tasks.reload();
                projects.reload();
              }}
            />
            <p className="muted mt-2 hidden text-sm sm:block">
              İpucu: <b>yarın</b>, <b>cuma</b>, <b>15.10</b> · <b>45dk</b>, <b>1s</b> · <b>!1</b>–<b>!4</b> öncelik · <b>#liste</b> ·{" "}
              <b>her gün/hafta/ay</b>
            </p>
          </div>
        )}
        {tasks.loading && <div className="space-y-3" aria-busy="true" aria-label="Yükleniyor"><div className="skeleton h-16" /><div className="skeleton h-16" /><div className="skeleton h-16" /><div className="skeleton h-16" /></div>}
        {!tasks.loading && list.length === 0 && (
          <div className="card py-12 text-center">
            <ListTodo className="muted mx-auto mb-2" />
            <p className="muted text-sm">Burada görev yok.</p>
          </div>
        )}
        {groups.map((g) => (
          <div key={g.key} className="card">
            <h3 className={`mb-1 px-2 text-sm font-semibold ${g.key === "Gecikmiş" ? "text-red-700 dark:text-red-400" : ""}`}>
              {g.key} <span className="muted font-normal">· {g.items.length}</span>
            </h3>
            {g.key === "Gecikmiş" && g.items.length > 3 && (
              <button
                className="btn-ghost mb-1 min-h-11 w-full justify-center text-sm"
                disabled={planning}
                onClick={() => planla({ taskIds: g.items.map((t) => t.id) })}
              >
                {g.items.length} gecikmiş · Hepsini yeniden yerleştir
              </button>
            )}
            <AnimatePresence initial={false}>
            {g.items.map((t) => {
              const s = subs(t.id);
              return (
                <ListItem key={t.id}>
                <TaskItem
                  task={t}
                  project={projects.data?.find((p) => p.id === t.project_id)}
                  assigneeLabel={isShared(t) ? ownerLabel(t) : undefined}
                  onToggle={() => toggle(t)}
                  onClick={() => setEditing(t)}
                  subCount={{ done: s.filter((x) => x.status === "done").length, total: s.length }}
                />
                </ListItem>
              );
            })}
            </AnimatePresence>
          </div>
        ))}
        {scope === "shared" && <OrtakBosZaman />}
      </section>

      <TaskEditor
        task={editing}
        subtasks={editing ? subs(editing.id) : []}
        projects={projects.data ?? []}
        users={users}
        sharedIds={sharedIds}
        onClose={() => setEditing(null)}
        onChanged={tasks.reload}
      />
    </div>
  );
}

function ListeSecici({
  baslik,
  filter,
  setFilter,
  counts,
  projects,
  me,
  newProject,
  setNewProject,
  addProject,
  removeProject,
}: {
  baslik: string;
  filter: Filter;
  setFilter: (f: Filter) => void;
  counts: (f: Filter) => number | null;
  projects: Project[];
  me?: string;
  newProject: string;
  setNewProject: (v: string) => void;
  addProject: () => Promise<void>;
  removeProject: (p: Project) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const kok = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const dis = (e: PointerEvent) => !kok.current?.contains(e.target as Node) && setOpen(false);
    const tus = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", dis);
    document.addEventListener("keydown", tus);
    return () => {
      document.removeEventListener("pointerdown", dis);
      document.removeEventListener("keydown", tus);
    };
  }, [open]);
  const sec = (f: Filter) => {
    setFilter(f);
    setOpen(false);
  };
  const secenek = (aktif: boolean, onClick: () => void, count: number | null, children: React.ReactNode) => (
    <button
      onClick={onClick}
      aria-current={aktif ? "true" : undefined}
      className={`flex min-h-11 w-full items-center gap-2 whitespace-nowrap rounded-lg px-3 text-left text-sm ${aktif ? "bg-brand-50 font-medium text-brand-700 dark:bg-brand-500/15 dark:text-brand-100" : "hover:bg-black/5 dark:hover:bg-white/5"}`}
    >
      {children}
      {count != null && count > 0 && <span className="muted ml-auto pl-2 text-sm">{count}</span>}
    </button>
  );
  return (
    <div ref={kok} className="relative min-w-0">
      <button
        className="flex min-h-11 max-w-full items-center gap-2 rounded-xl border border-theme px-3 text-lg font-bold tracking-tight"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="truncate">{baslik}</span>
        <ChevronDown size={18} aria-hidden />
      </button>
      {open && (
        <div className="card absolute left-0 top-full z-30 mt-1 max-h-[70dvh] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto p-2 shadow-lg" role="menu">
          {FILTERS.map(({ id, label, icon: Icon }) => (
            <div key={id}>
              {secenek(filter === id, () => sec(id), counts(id), (
                <>
                  <Icon size={16} aria-hidden /> {label}
                </>
              ))}
            </div>
          ))}
          {projects.length > 0 && <p className="label mt-2 px-3">Listelerim</p>}
          {projects.map((p) => (
            <div key={p.id} className="flex items-center">
              <div className="min-w-0 flex-1">
                {secenek(filter === `p:${p.id}`, () => sec(`p:${p.id}`), counts(`p:${p.id}`), (
                  <>
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
                    <span className="truncate">{p.name}</span>
                  </>
                ))}
              </div>
              {p.user_id === me && (
                <button onClick={() => removeProject(p)} className="grid h-11 w-11 shrink-0 place-items-center text-red-600" aria-label={`${p.name} listesini sil`}>
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
          <div className="mt-2 flex gap-1 border-t border-theme pt-2">
            <input
              className="input min-h-11 py-1.5"
              placeholder="Yeni liste"
              aria-label="Yeni liste adı"
              value={newProject}
              onChange={(e) => setNewProject(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addProject().then(() => setOpen(false))}
            />
            <button className="btn-ghost h-11 w-11 shrink-0 p-0" onClick={() => addProject().then(() => setOpen(false))} aria-label="Liste ekle">
              <Plus size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function TaskEditor({
  task,
  subtasks,
  projects,
  users,
  sharedIds,
  onClose,
  onChanged,
}: {
  task: Task | null;
  subtasks: Task[];
  projects: Project[];
  users: UserInfo[];
  sharedIds: Set<string>;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [form, setForm] = useState<Partial<Task>>({});
  const [sub, setSub] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (task) setForm(task);
  }, [task]);

  if (!task) return null;
  const set = (patch: Partial<Task>) => setForm((f) => ({ ...f, ...patch }));

  const save = async () => {
    setBusy(true);
    try {
      await api(`/api/tasks/${task.id}`, {
        method: "PATCH",
        body: {
          title: form.title,
          notes: form.notes,
          priority: form.priority,
          due: form.due || null,
          duration_min: Math.max(5, form.duration_min ?? 30),
          project_id: form.project_id || null,
          assignee: form.assignee || null,
          repeat: form.repeat || null,
          chunk_min: form.chunk_min || null,
          no_split: form.no_split ? 1 : 0,
          time_pref: form.time_pref || null,
        },
      });
      onChanged();
      onClose();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const id = task.id;
    await api(`/api/tasks/${task.id}`, { method: "DELETE" });
    onChanged();
    onClose();
    // Silme geri alınabilir: sunucu görevi (ve alt görevlerini) olduğu gibi geri yazar
    toast("Görev silindi", "info", {
      action: {
        label: "Geri al",
        onClick: async () => {
          try {
            await api("/api/tasks/restore", { body: { id } });
            toast("Görev geri getirildi", "success");
            emitChanged();
            onChanged();
          } catch (e) {
            toast((e as Error).message, "error");
          }
        },
      },
    });
  };

  const scheduleThis = async () => {
    setBusy(true);
    try {
      await save();
      const r = await api<{ planned: { start: string }[]; unplanned: { minutesLeft: number }[] }>("/api/schedule", { body: { taskIds: [task.id] } });
      const first = r.planned[0];
      toast(
        first
          ? `${r.planned.length > 1 ? `${r.planned.length} parça planlandı, ilki ` : "Planlandı: "}${new Date(first.start).toLocaleString("tr-TR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}${r.unplanned.length ? ` · ${r.unplanned[0].minutesLeft} dk sığmadı` : ""}`
          : "Uygun boş zaman bulunamadı (günlük sınır ya da planlama saatleri dolu olabilir)",
        first ? "success" : "error",
      );
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const unschedule = async () => {
    await api(`/api/tasks/${task.id}?only=blocks`, { method: "DELETE" });
    toast("Gelecekteki zaman blokları takvimden kaldırıldı");
    onChanged();
    onClose();
  };

  const addSub = async () => {
    if (!sub.trim()) return;
    await api("/api/tasks", { body: { title: sub, parent_id: task.id, project_id: task.project_id, due: task.due, duration_min: 30 } });
    setSub("");
    onChanged();
  };

  const toggleSub = async (s: Task) => {
    await api(`/api/tasks/${s.id}`, { method: "PATCH", body: { status: s.status === "done" ? "todo" : "done" } });
    onChanged();
  };

  return (
    <Modal open onClose={onClose} title="Görevi düzenle" wide>
      <div className="space-y-3">
        <input className="input text-base font-medium" value={form.title ?? ""} onChange={(e) => set({ title: e.target.value })} />
        <textarea
          className="input min-h-20"
          placeholder="Notlar"
          value={form.notes ?? ""}
          onChange={(e) => set({ notes: e.target.value })}
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div>
            <span className="label">Son tarih</span>
            <input type="date" className="input" value={form.due ?? ""} onChange={(e) => set({ due: e.target.value || null })} />
          </div>
          <div className="col-span-2 min-w-0">
            <span className="label">Süre</span>
            <DurationPicker
              className="max-w-full"
              value={{ hours: Math.floor((form.duration_min ?? 30) / 60), minutes: (form.duration_min ?? 30) % 60 }}
              maxHours={24}
              maxMinutes={59}
              hoursLabel="sa"
              minutesLabel="dk"
              onChange={(d) => set({ duration_min: d.hours * 60 + d.minutes })}
            />
          </div>
          <div>
            <span className="label">Öncelik</span>
            <select className="input" value={form.priority ?? 4} onChange={(e) => set({ priority: Number(e.target.value) })}>
              {[1, 2, 3, 4].map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABEL[p]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="label">Liste</span>
            <select className="input" value={form.project_id ?? ""} onChange={(e) => set({ project_id: e.target.value || null })}>
              <option value="">Yok</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          {form.project_id && sharedIds.has(form.project_id) && (
            <div>
              <span className="label">Kimin işi</span>
              <select className="input" value={form.assignee ?? ""} onChange={(e) => set({ assignee: e.target.value || null })}>
                <option value="">Oluşturan ({users.find((u) => u.id === task.user_id)?.display_name ?? "?"})</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.display_name}
                  </option>
                ))}
                <option value="ikimiz">İkimiz</option>
              </select>
            </div>
          )}
          <div>
            <span className="label">Parçalara böl</span>
            <select className="input" value={form.chunk_min ?? ""} onChange={(e) => set({ chunk_min: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Tek blok</option>
              {[30, 45, 60, 90, 120].map((m) => (
                <option key={m} value={m}>
                  {m} dk parçalar
                </option>
              ))}
            </select>
            <label className="mt-2 flex items-center gap-2 text-xs">
              <input type="checkbox" checked={Boolean(form.no_split)} onChange={(e) => set({ no_split: e.target.checked ? 1 : 0 })} />
              Bölünmez: uzun olsa da tek blok kalsın
            </label>
          </div>
          <div>
            <span className="label">Zaman tercihi</span>
            <select className="input" value={form.time_pref ?? ""} onChange={(e) => set({ time_pref: (e.target.value || null) as Task["time_pref"] })}>
              <option value="">Fark etmez</option>
              {Object.entries(TIME_PREFS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="label">Tekrar</span>
            <select
              className="input"
              value={form.repeat ?? ""}
              onChange={(e) => set({ repeat: (e.target.value || null) as Task["repeat"] })}
            >
              <option value="">Yok</option>
              <option value="daily">Her gün</option>
              <option value="weekly">Her hafta</option>
              <option value="monthly">Her ay</option>
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-theme p-3">
          <p className="mb-2 text-sm font-semibold">Alt görevler</p>
          {subtasks.map((s) => (
            <label key={s.id} className="flex items-center gap-2 py-1 text-sm">
              <input type="checkbox" checked={s.status === "done"} onChange={() => toggleSub(s)} />
              <span className={s.status === "done" ? "muted line-through" : ""}>{s.title}</span>
            </label>
          ))}
          <div className="mt-2 flex gap-2">
            <input
              className="input py-1.5"
              placeholder="Alt görev ekle"
              value={sub}
              onChange={(e) => setSub(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addSub()}
            />
            <button className="btn-ghost px-2" onClick={addSub} aria-label="Alt görev ekle">
              <Plus size={16} />
            </button>
          </div>
        </div>

        <div className="surface-2 rounded-xl p-3 text-xs">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-semibold">Takvimde ayrılan süre</span>
            <span className="tabular-nums">
              {task.scheduled_min ?? 0} / {form.duration_min ?? task.duration_min} dk
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
            <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.min(100, ((task.scheduled_min ?? 0) / (form.duration_min || task.duration_min)) * 100)}%` }} />
          </div>
          <p className="muted mt-1.5">
            {task.event_start
              ? `Sıradaki blok: ${new Date(task.event_start).toLocaleString("tr-TR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}`
              : "Henüz takvime yerleştirilmedi"}
            {form.chunk_min ? ` · ${form.chunk_min} dakikalık parçalarla, mümkünse farklı günlere dağıtılır` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <DeleteButton label="Görevi sil" onConfirm={remove} />
          <div className="flex flex-wrap gap-2">
            {(task.scheduled_min ?? 0) > 0 && (
              <button className="btn-ghost" onClick={unschedule} disabled={busy}>
                <CalendarX size={16} /> Takvimden kaldır
              </button>
            )}
            {task.status === "todo" && (task.scheduled_min ?? 0) < (form.duration_min ?? task.duration_min) && (
              <button className="btn-ghost" onClick={scheduleThis} disabled={busy}>
                <Sparkles size={16} /> {(task.scheduled_min ?? 0) > 0 ? "Kalanı yerleştir" : "Boş zamana yerleştir"}
              </button>
            )}
            <button className="btn-primary" onClick={save} disabled={busy}>
              Kaydet
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
