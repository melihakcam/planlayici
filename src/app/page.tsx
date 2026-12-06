"use client";

import { Star } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import BlockOutcome, { type OutcomeKey } from "@/components/BlockOutcome";
import GunSonu from "@/components/GunSonu";
import EventModal, { type EventDraft } from "@/components/EventModal";
import GuneBasla from "@/components/GuneBasla";
import UndoCard from "@/components/UndoCard";
import PlanBandi, { type Kaydirma, type YenidenPlan } from "@/components/PlanBandi";
import TaskItem from "@/components/TaskItem";
import PlanKuyrugu, { type Bosluk, type Kuyruk } from "@/components/PlanKuyrugu";
import ProgramHatirlatma from "@/components/ProgramHatirlatma";
import VardiyaEkle from "@/components/VardiyaEkle";
import { hedefYuzdesi } from "@/components/yeni/zaman";
import GunHalkasi from "@/components/yeni/GunHalkasi";
import RiskRozeti from "@/components/yeni/RiskRozeti";
import { riskHesapla } from "@/components/yeni/risk";
import { selamla } from "@/components/yeni/selam";
import ZamanNehri, { type NehirOgesi } from "@/components/yeni/ZamanNehri";
import type { BlokTuru } from "@/components/yeni/zaman";
import { oturumMu } from "@/lib/engine/oturum";
import { isWorkTitle } from "@/lib/engine/place";
import type { CapacityResult } from "@/lib/engine/capacity";
import type { SeriDurumu } from "@/lib/seri";
import { AnimatePresence, ListItem } from "@/components/motion";
import { celebrateOncePerDay } from "@/lib/kutlama";
import type { Progress } from "@/lib/progress";
import { emitChanged, onChanged, toast } from "@/components/toast";
import { addDays, api, fmtMinutes, fmtTime, useApi, ymd } from "@/lib/client";
import { oneriListesi } from "@/lib/plan-oneri";
import { eventColor, type EventRow, type Habit, type ProjectStats, type Task } from "@/lib/types";

/** Katlanan bölüm ilk açılışta yüklenir. */
const Ayrintilar = dynamic(() => import("@/components/Ayrintilar"), { loading: () => <div className="skeleton mt-4 h-40" aria-busy="true" /> });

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
  const gun = useApi<{ state: { startMs: number } | null }>("/api/gun");
  const kaydirma = useApi<Kaydirma>("/api/kaydir");
  const missed = status.data?.missed ?? 0;
  const yeniplan = useApi<YenidenPlan>(missed > 0 ? "/api/yeniplan" : null);
  const genis = useGenis();
  const [modal, setModal] = useState<{ event?: EventRow | null; draft?: EventDraft | null } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [detay, setDetay] = useState(false);
  const [vardiyaAcik, setVardiyaAcik] = useState(false);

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
    gun.reload();
    kaydirma.reload();
    yeniplan.reload();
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

  const turuGorev = (t: Task): BlokTuru => (t.due && t.due <= addYmd(today, 1) ? "songun" : t.energy === "derin" ? "derin" : "is");
  const turu = (e: EventRow): BlokTuru => {
    const t = e.task_id ? tasks.data?.find((x) => x.id === e.task_id) : undefined;
    if (t) return turuGorev(t);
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
  // Onay bekleyen bloklar (bekleyen yerleşim ve yeniden plan) halkada ve nehirde öneri olarak görünür; takvimdeki
  // öneri bloklarıyla aynı liste
  const oneriler = oneriListesi({ kuyruk: kuyruk.data, yeniplan: yeniplan.data })
    .filter((p) => ymd(new Date(p.start)) === today)
    .map((p) => {
      const t = tasks.data?.find((x) => x.id === p.taskId);
      return { id: `oneri:${p.taskId}:${p.start}`, baslangic: new Date(p.start), bitis: new Date(p.end), tur: t ? turuGorev(t) : ("is" as BlokTuru), baslik: p.title, oneri: true };
    });
  const gap = bosluk.data?.gap;
  const nehir: NehirOgesi[] = [
    ...blocks.filter((b) => b.tur !== "uyku").map((b) => ({ ...b, alt: `${fmtTime(b.baslangic)}–${fmtTime(b.bitis)}` })),
    ...oneriler.map((o) => ({ ...o, alt: `${fmtTime(o.baslangic)}–${fmtTime(o.bitis)} · onay bekliyor` })),
    ...(gap
      ? [{ id: "bosluk", baslangic: new Date(gap.start), bitis: new Date(gap.start + gap.dakika * 60_000), tur: "is" as const, baslik: `${gap.dakika} dk boşluk`, alt: gap.items[0].title, oneri: true }]
      : []),
  ];
  const current = blocks.find((b) => b.tur !== "uyku" && b.baslangic.getTime() <= now && b.bitis.getTime() > now);
  const next = [...blocks.filter((b) => b.tur !== "uyku").map((b) => ({ ...b, oneri: false })), ...oneriler]
    .filter((b) => b.baslangic.getTime() > now)
    .sort((a, b) => a.baslangic.getTime() - b.baslangic.getTime())[0];
  const currentEvent = timed.find((e) => e.id === current?.id);
  const open = (id: string) => {
    const e = timed.find((x) => x.id === id);
    if (e) setModal({ event: e });
  };
  const gecikmis = (tasks.data ?? []).filter((t) => t.status === "todo" && !t.parent_id && t.due && t.due < today);
  const risky = kuyruk.data?.unplanned.filter((u) => u.risk) ?? [];
  const riskTask = tasks.data?.find((t) => t.id === risky[0]?.taskId);
  // Veriler gelmeden rozet "rahat" demesin
  const riskHazir = Boolean(tasks.data && kuyruk.data && kapasite.data && free.data && (missed === 0 || yeniplan.data));
  const { seviye: level, metin: riskText } = riskHesapla({
    gecikmis: gecikmis.length,
    bekleyenBlok: oneriListesi({ kuyruk: kuyruk.data, yeniplan: yeniplan.data }).length,
    yetismeyen: risky.length,
    kayan: yeniplan.data?.items.length ?? 0,
    sigmayan: (kuyruk.data?.unplanned.length ?? 0) - risky.length,
    kapasite: kapasite.data?.capacity.level,
    kapasiteMesaji: kapasite.data?.capacity.messages[0],
    bosDakika: freeMin,
    bosMetin: fmtMinutes(freeMin),
    yetismeyenOzet: risky.length ? `${risky[0].title}: ${risky[0].reason}` : undefined,
  });
  const unanswered = timed.filter(
    (e) => (e.task_id ? !taskDone.has(e.task_id) : oturumMu(e.series_id)) && e.end_ms < now && !outcomeOf.get(e.id),
  );
  const selam = selamla(new Date(now), gun.data?.state?.startMs);
  const streak = Math.max(seri.data?.plan.current ?? 0, seri.data?.close.current ?? 0);
  // Sıfır olan kutu gösterilmez
  const odakDk = progress.data?.today.focusMinutes ?? 0;
  const hedefPuan = progress.data?.today.score ?? 0;
  const istatistik = [
    odakDk > 0 && `Odak ${odakDk} / ${progress.data?.today.focusGoal ?? 0} dk`,
    hedefPuan > 0 && `Hedef ${hedefYuzdesi(hedefPuan)}`,
    streak > 0 && `🔥 ${streak} gün`,
  ].filter(Boolean) as string[];
  const kalanDk = current ? Math.max(1, Math.ceil((current.bitis.getTime() - now) / 60_000)) : 0;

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

  const baslik = (
    <div className="aurora seffaf space-y-2">
      <div className="flex items-center gap-3">
        <GunHalkasi
          kompakt
          bloklar={[...blocks, ...oneriler]}
          simdi={new Date(now)}
          aktif={current ? { baslik: current.baslik, bitis: current.bitis } : undefined}
          onSec={open}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-2xl font-extrabold leading-tight tracking-tight">{selam}</h1>
              <p className="muted text-sm">{new Date(now).toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" })}</p>
            </div>
            <button className="btn-ghost min-h-11 shrink-0" onClick={newEvent}>
              Etkinlik
            </button>
          </div>
          <p className="text-sm font-medium">
            {current ? (
              <>
                Şimdi: {current.baslik} <span className="muted">· {fmtMinutes(kalanDk)} kalan</span>
              </>
            ) : (
              <span className="muted">Şimdi: süren iş yok</span>
            )}
          </p>
          <p className="text-sm">
            <span className="muted">Sıradaki:</span> {next ? `${next.baslik} ${fmtTime(next.baslangic)}${next.oneri ? " (öneri)" : ""}` : "başka iş yok"}
          </p>
        </div>
      </div>
      {riskHazir ? <RiskRozeti kompakt seviye={level} metin={riskText} /> : <div className="skeleton h-11" aria-busy="true" aria-label="Gün değerlendiriliyor" />}
      <ProgramHatirlatma kompakt />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {currentEvent?.task_id ? (
          <Link href={`/odak?task=${currentEvent.task_id}`} className="btn-primary min-h-11 px-5">
            Başla
          </Link>
        ) : (
          <Link href="/odak" className="btn-ghost min-h-11 px-4">
            Odaklan
          </Link>
        )}
        {istatistik.length > 0 && <p className="muted text-sm">{istatistik.join(" · ")}</p>}
      </div>
    </div>
  );

  const planBandi = (
    <PlanBandi
      gecikmis={gecikmis}
      kuyruk={kuyruk.data}
      yeniplan={yeniplan.data}
      kaydirma={kaydirma.data}
      yetismeyenGorev={riskTask}
      onDone={reloadAll}
    />
  );
  const vardiya = (
    <div className="flex flex-col items-end gap-2">
      <button type="button" className="btn-ghost min-h-11 text-sm" aria-expanded={vardiyaAcik} onClick={() => setVardiyaAcik(!vardiyaAcik)}>
        {vardiyaAcik ? "Vazgeç" : "+ Vardiya ekle"}
      </button>
      {vardiyaAcik && <VardiyaEkle gun={today} className="card w-full justify-end" onEklendi={() => setVardiyaAcik(false)} />}
    </div>
  );
  const gelen = (inbox.data?.length ?? 0) > 0 && (
    <Link href="/gelen-kutusu" className="card flex min-h-11 items-center justify-between py-2 text-sm font-medium">
      <span>Gelen: {inbox.data!.length}</span>
      <span aria-hidden>→</span>
    </Link>
  );
  const bittiMi = unanswered.length > 0 && (
    <section className="card space-y-2" aria-label="Biten bloklar">
      <h2 className="font-semibold">Bitti mi?</h2>
      {unanswered.slice(-3).map((e) => (
        <div key={e.id}>
          <p className="text-sm">{e.title}</p>
          <BlockOutcome eventId={e.id} blockMin={Math.round((e.end_ms - e.start_ms) / 60_000)} outcome={outcomeOf.get(e.id)} oturum={!e.task_id} />
        </div>
      ))}
    </section>
  );
  const tumGun = allDay.length > 0 && (
    <div className="flex flex-wrap gap-2">
      {allDay.map((e) => (
        <button key={e.id} onClick={() => setModal({ event: e })} className="chip min-h-11 px-3 text-white" style={{ background: eventColor(e) }}>
          {e.title}
        </button>
      ))}
    </div>
  );
  const nehirKarti = (
    <div className="aurora seffaf">
      <ZamanNehri ogeler={nehir} simdi={new Date(now)} enerji={sabit.data?.enerji} onSec={open} />
    </div>
  );
  const ayrintilar = (
    <details onToggle={(e) => e.currentTarget.open && setDetay(true)}>
      <summary className="card flex min-h-11 cursor-pointer items-center font-semibold">Görevler, alışkanlıklar ve ayrıntılar</summary>
      {detay && (
        <div className="mt-4 space-y-4">
          <GuneBasla bolum="ayrinti" />
          <Ayrintilar
            today={today}
            tasks={tasks.data ?? []}
            todayTasks={todayTasks}
            projects={projects.data ?? []}
            habits={todaysHabits}
            onTaskAdded={tasks.reload}
            onToggle={toggleTask}
            onHabit={logHabit}
          />
        </div>
      )}
    </details>
  );

  const sol = (
    <>
      {baslik}
      <GuneBasla />
      {bittiMi}
      {tumGun}
      {nehirKarti}
    </>
  );
  const sag = (
    <>
      <UndoCard />
      {planBandi}
      {vardiya}
      <PlanKuyrugu bosluk={gap} onDone={reloadAll} />
      {gelen}
      <TopThree tasks={tasks.data ?? []} today={today} onToggle={toggleTask} />
      <GunSonu />
      {ayrintilar}
    </>
  );

  return (
    <div className={`mx-auto space-y-4 ${genis ? "max-w-6xl" : "max-w-2xl"}`}>
      {genis ? (
        <div className="grid grid-cols-[minmax(0,1fr)_24rem] items-start gap-6">
          <div className="space-y-4">{sol}</div>
          <div className="space-y-4">{sag}</div>
        </div>
      ) : (
        <>
          {baslik}
          <GuneBasla />
          <UndoCard />
          {planBandi}
          {vardiya}
          <PlanKuyrugu bosluk={gap} onDone={reloadAll} />
          {bittiMi}
          {tumGun}
          {nehirKarti}
          {gelen}
          <TopThree tasks={tasks.data ?? []} today={today} onToggle={toggleTask} />
          <GunSonu />
          {ayrintilar}
        </>
      )}

      <EventModal open={!!modal} onClose={() => setModal(null)} event={modal?.event} draft={modal?.draft} onSaved={reloadAll} />
    </div>
  );
}

/** Geniş ekran (masaüstü): iki sütun */
function useGenis() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(min-width: 1024px)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => false,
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
          <Link href="/planla" className="inline-flex min-h-11 items-center font-semibold text-brand-600 hover:underline">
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
