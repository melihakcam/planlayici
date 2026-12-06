"use client";

import { Bell, Download, ExternalLink, Layers, Link2, LogOut, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { emitChanged, toast } from "@/components/toast";
import { api, useApi, WEEKDAYS_SHORT } from "@/lib/client";
import CaptureCard from "@/components/CaptureCard";
import PushCard from "@/components/PushCard";
import ThemePicker from "@/components/ThemePicker";
import type { ThemeId } from "@/lib/tema";
import type { CalendarRow } from "@/lib/types";

type GoogleStatus = {
  configured: boolean;
  connected: boolean;
  needsReconnect?: boolean;
  redirectUri: string;
  email: string | null;
  name: string | null;
  picture: string | null;
  lastSync: string | null;
  lastError: string | null;
  pending: number;
};

type Settings = {
  planMode: "oneri" | "otomatik";
  theme: ThemeId;
  notify: import("@/lib/settings").Settings["notify"];
  workStart: string;
  workEnd: string;
  workDays: string;
  timeZone: string;
  defaultDuration: number;
  bufferMin: number;
  planDays: number;
  reminderMin: number;
  weekStart: number;
  pomodoroFocus: number;
  pomodoroBreak: number;
  pomodoroLong: number;
  planCalendarId: string;
  daySchedule: Record<string, { start: string; end: string } | null> | null;
  autoReschedule: boolean;
  dailyMaxMinutes: number;
  dailyFocusGoal: number;
  jobBlock: { days: string; start: string; end: string } | null;
  shifts: { date: string; start: string; end: string }[];
  travelWorkMin: number;
  travelSchoolMin: number;
  city: string;
  longBreakMin: number;
  sleep: { bedtime: string; wake: string };
  wakeHours: number;
};

const WEEKDAYS_LONG = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];

const ROLE_LABEL: Record<string, string> = { owner: "Sahibi", writer: "Düzenleyebilir", reader: "Salt okunur", local: "Sadece planlayıcıda" };

const GOOGLE_MESSAGES: Record<string, [string, "success" | "error" | "info"]> = {
  baglandi: ["Google Takvim bağlandı ve senkronize edildi", "success"],
  iptal: ["Google bağlantısı iptal edildi", "info"],
  gecersiz: ["Güvenlik doğrulaması başarısız, tekrar deneyin", "error"],
  hata: ["Google bağlantısı kurulamadı. Terminal çıktısını kontrol edin.", "error"],
  "izin-eksik": [
    "Takvim izni verilmedi. Tekrar bağlanın ve izin ekranında takvim kutucuğunu işaretleyin.",
    "error",
  ],
  yapilandirilmamis: ["Önce .env.local dosyasına Google anahtarlarını ekleyin", "error"],
};

export default function SettingsPage() {
  const google = useApi<GoogleStatus>("/api/google");
  const settings = useApi<Settings>("/api/settings");
  const calendars = useApi<CalendarRow[]>("/api/calendars");
  const [calBusy, setCalBusy] = useState<string | null>(null);
  const [form, setForm] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (settings.data) setForm(settings.data);
  }, [settings.data]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("google");
    if (q && GOOGLE_MESSAGES[q]) {
      toast(...GOOGLE_MESSAGES[q]);
      window.history.replaceState(null, "", "/ayarlar");
      if (q === "baglandi") emitChanged();
    }
  }, []);

  const sync = async () => {
    setBusy(true);
    try {
      await api("/api/google", { method: "POST" });
      toast("Senkronize edildi", "success");
      emitChanged();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
      google.reload();
      calendars.reload();
    }
  };

  const disconnect = async () => {
    if (!confirm("Google Takvim bağlantısı kesilsin mi? Google'dan gelen etkinlikler uygulamadan kaldırılır (Google'da silinmez).")) return;
    await api("/api/google", { method: "DELETE" });
    toast("Bağlantı kesildi");
    google.reload();
    calendars.reload();
    emitChanged();
  };

  const save = async () => {
    if (!form) return;
    try {
      setForm(await api<Settings>("/api/settings", { method: "PUT", body: form }));
      toast("Ayarlar kaydedildi", "success");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const toggleCalendar = async (c: CalendarRow) => {
    if (c.selected && !confirm(`"${c.summary}" senkrondan çıkarılsın mı? Etkinlikleri uygulamadan kaldırılır (Google'da kalır).`)) return;
    setCalBusy(c.id);
    try {
      calendars.setData(await api<CalendarRow[]>(`/api/calendars/${encodeURIComponent(c.id)}`, { method: "PATCH", body: { selected: !c.selected } }));
      emitChanged();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setCalBusy(null);
    }
  };

  const setPlanCalendar = async (id: string) => {
    setForm((f) => (f ? { ...f, planCalendarId: id } : f));
    await api("/api/settings", { method: "PUT", body: { planCalendarId: id } });
    toast("Varsayılan takvim güncellendi", "success");
  };

  const themeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const set = (p: Partial<Settings>) => setForm((f) => (f ? { ...f, ...p } : f));

  // Güne özel saatler; henüz ayarlanmadıysa genel çalışma saatlerinden türetilir.
  const daySchedule: Record<string, { start: string; end: string } | null> =
    form?.daySchedule ??
    Object.fromEntries(
      [0, 1, 2, 3, 4, 5, 6].map((d) => [
        String(d),
        form?.workDays.includes(String(d)) ? { start: form.workStart, end: form.workEnd } : null,
      ]),
    );
  const setDay = (d: number, win: { start: string; end: string } | null) =>
    set({ daySchedule: { ...daySchedule, [String(d)]: win } });
  const writableCals = (calendars.data ?? []).filter((c) => c.selected && c.access_role !== "reader");
  const g = google.data;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Ayarlar</h1>

      <a href="/baglantilar" className="card flex items-center gap-3 hover:bg-black/5">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/15">
          <Link2 size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Bağlantılar</span>
          <span className="muted block text-xs">Gmail, Drive, Notion, ClickUp ve Slack&apos;ten işleri otomatik al.</span>
        </span>
      </a>

      <a href="#bildirimler" className="card flex items-center gap-3 hover:bg-black/5">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/15">
          <Bell size={20} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Bildirim tercihleri</span>
          <span className="muted block text-xs">Hangi bildirim ne zaman gelsin.</span>
        </span>
      </a>

      {form && (
        <ThemePicker
          theme={form.theme}
          onPick={(id) => {
            set({ theme: id });
            // Ok tuşlarıyla gezerken yalnızca son seçim kaydedilir
            clearTimeout(themeTimer.current);
            themeTimer.current = setTimeout(() => {
              api("/api/settings", { method: "PUT", body: { theme: id } }).catch((e) => toast((e as Error).message, "error"));
            }, 500);
          }}
        />
      )}

      {/* Google Takvim */}
      <section className="card space-y-4">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/15">
            <Link2 size={20} />
          </span>
          <div>
            <h2 className="font-semibold">Google Takvim</h2>
            <p className="muted text-xs">Etkinlikler iki yönlü senkronize edilir.</p>
          </div>
        </div>

        {!g && <div className="space-y-3" aria-busy="true" aria-label="Yükleniyor"><div className="skeleton h-12" /></div>}

        {g && !g.configured && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
            <p className="mb-2 font-semibold">Google anahtarları henüz eklenmemiş</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                <a className="underline" href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">
                  Google Cloud Console
                </a>{" "}
                üzerinde yeni proje oluştur.
              </li>
              <li>
                <a className="underline" href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noreferrer">
                  Google Calendar API
                </a>{" "}
                → <b>Enable</b>.
              </li>
              <li>
                <b>OAuth consent screen</b> → External → uygulama adı ve e-posta → <b>Test users</b>&apos;a kendi Gmail adresini ekle.
              </li>
              <li>
                <b>Credentials</b> → Create credentials → <b>OAuth client ID</b> → Web application.
              </li>
              <li>
                Authorized redirect URI: <code className="break-all rounded bg-black/10 px-1">{g.redirectUri}</code>
              </li>
              <li>
                Proje klasöründe <code className="rounded bg-black/10 px-1">.env.local</code> dosyasına <code>GOOGLE_CLIENT_ID</code> ve{" "}
                <code>GOOGLE_CLIENT_SECRET</code> değerlerini yaz, sunucuyu yeniden başlat.
              </li>
            </ol>
            <p className="mt-2">Ayrıntılı anlatım: README.md</p>
          </div>
        )}

        {g?.configured && !g.connected && (
          <div className="space-y-3">
            {g.needsReconnect && (
              <p className="text-sm font-medium text-amber-700 dark:text-amber-300">Google bağlantısı koptu. Tek tıkla yeniden bağlanabilirsin; verilerin korunur.</p>
            )}
            {g.lastError && <p className="text-sm text-red-600">{g.lastError}</p>}
            <a href="/api/google/connect" className="btn-primary">
              <ExternalLink size={16} /> {g.needsReconnect ? "Yeniden bağlan" : "Google hesabını bağla"}
            </a>
            <p className="muted text-xs">
              Google&apos;ın &quot;Bu uygulama doğrulanmadı&quot; uyarısı çıkarsa: <b>Gelişmiş</b> → <b>… adresine git</b>. Bu, kendi oluşturduğun uygulama için normaldir.
            </p>
          </div>
        )}

        {g?.connected && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-xl border border-theme p-3">
              {g.picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={g.picture} alt="" className="h-10 w-10 rounded-full" referrerPolicy="no-referrer" />
              ) : (
                <span className="h-10 w-10 rounded-full bg-brand-600" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{g.name}</p>
                <p className="muted truncate text-xs">{g.email}</p>
              </div>
              <span className="chip bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">Bağlı</span>
            </div>
            <p className="muted text-xs">
              Son senkron: {g.lastSync ? new Date(g.lastSync).toLocaleString("tr-TR") : "—"}
              {g.pending > 0 && ` · ${g.pending} değişiklik gönderilmeyi bekliyor`}
            </p>
            {g.lastError && <p className="text-sm text-amber-600">Son hata: {g.lastError}</p>}
            {(calendars.data ?? []).length > 0 && (
              <div className="space-y-3 rounded-xl border border-theme p-3">
                <div>
                  <p className="text-sm font-semibold">Takvimler</p>
                  <p className="muted text-xs">İşaretli takvimler senkronize edilir ve akıllı planlamada dolu saat sayılır.</p>
                </div>
                <ul className="space-y-1">
                  {calendars.data!.filter((c) => !c.id.startsWith("local:")).map((c) => (
                    <li key={c.id}>
                      <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-black/5 dark:hover:bg-white/5">
                        <input
                          type="checkbox"
                          checked={Boolean(c.selected)}
                          disabled={calBusy === c.id}
                          onChange={() => toggleCalendar(c)}
                        />
                        <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: c.color }} />
                        <span className="min-w-0 flex-1 truncate text-sm">
                          {c.summary}
                          {c.is_primary ? <span className="muted"> · birincil</span> : null}
                        </span>
                        <span className="muted shrink-0 text-xs">{calBusy === c.id ? "…" : (ROLE_LABEL[c.access_role] ?? c.access_role)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
                <label className="block">
                  <span className="label">Yeni etkinlikler ve akıllı planlama bu takvime yazılsın</span>
                  <select className="input" value={form?.planCalendarId ?? "primary"} onChange={(e) => setPlanCalendar(e.target.value)}>
                    {writableCals.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.summary}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" onClick={sync} disabled={busy}>
                <RefreshCw size={16} className={busy ? "animate-spin" : ""} /> Şimdi senkronize et
              </button>
              <button className="btn-danger" onClick={disconnect}>
                <LogOut size={16} /> Bağlantıyı kes
              </button>
            </div>
          </div>
        )}
      </section>

      <LocalCalendars calendars={calendars.data ?? []} onChange={(list) => { calendars.setData(list); emitChanged(); }} />

      {form && (
        <>
          {/* Planlama */}
          <section className="card space-y-4">
            <div>
              <h2 className="font-semibold">Planlama saatleri</h2>
              <p className="muted text-xs">
                Akıllı planlama işleri sadece bu saatlere yerleştirir. Ders, iş, toplantı gibi sabit işlerin Google
                Takvim&apos;den gelir ve dolu sayılır; burada sadece projelere ayırabileceğin genel aralığı belirle.
              </p>
            </div>
            <div className="space-y-1.5">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                const win = daySchedule[String(d)];
                return (
                  <div key={d} className="flex items-center gap-2">
                    <label className="flex w-24 shrink-0 items-center gap-2 text-sm">
                      <input type="checkbox" checked={Boolean(win)} onChange={(e) => setDay(d, e.target.checked ? { start: form.workStart, end: form.workEnd } : null)} />
                      {WEEKDAYS_LONG[d]}
                    </label>
                    {win ? (
                      <>
                        <input type="time" className="input max-w-32 py-1.5" value={win.start} onChange={(e) => setDay(d, { ...win, start: e.target.value })} />
                        <span className="muted">–</span>
                        <input type="time" className="input max-w-32 py-1.5" value={win.end} onChange={(e) => setDay(d, { ...win, end: e.target.value })} />
                      </>
                    ) : (
                      <span className="muted text-xs">Bu gün planlama yapılmaz</span>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="muted text-xs">
              Günlük sınır, akıllı planlamanın bir güne koyacağı görev bloklarının toplamıdır; ders ve sabit etkinlikler buna dahil değildir. 0 = sınır yok.
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="Kaç gün ileri planla">
                <Num value={form.planDays} min={1} max={30} onChange={(v) => set({ planDays: v })} />
              </Field>
              <Field label="İşler arası mola (dk)">
                <Num value={form.bufferMin} min={0} max={60} onChange={(v) => set({ bufferMin: v })} />
              </Field>
              <Field label="Günde en fazla iş (saat)">
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={16}
                  step={0.5}
                  value={form.dailyMaxMinutes / 60}
                  onChange={(e) => set({ dailyMaxMinutes: Math.round(Math.min(16, Math.max(0, Number(e.target.value) || 0)) * 60) })}
                />
              </Field>
              <Field label="Günlük odak hedefi (dk)">
                <Num value={form.dailyFocusGoal} min={15} max={600} onChange={(v) => set({ dailyFocusGoal: v })} />
              </Field>
            </div>
            <label className="flex items-start gap-3 rounded-xl border border-theme p-3">
              <input type="checkbox" className="mt-1" checked={form.autoReschedule} onChange={(e) => set({ autoReschedule: e.target.checked })} />
              <span>
                <span className="block text-sm font-medium">Kayan işler için plan önerisi bildir</span>
                <span className="muted block text-xs">
                  Planlandığı saat geçmiş ama tamamlanmamış işler için yeni plan önerisi hazırlanır ve haber verilir.
                  Takvim kendiliğinden değişmez; öneriyi Bugün ekranında sen onaylarsın.
                </span>
              </span>
            </label>
          </section>

          {/* Planlama modu */}
          <section className="card space-y-3">
            <h2 className="font-semibold">Planlama modu</h2>
            {(
              [
                ["oneri", "Öner, ben onaylayayım", "Plan önerilir; sen onaylamadan takvim değişmez. Yarının planı ve yeniden plan Bugün/Planla ekranında onayını bekler."],
                ["otomatik", "Otomatik kur + geri al", "Yarının planı akşam kendiliğinden kurulur, kayan işler yeniden planlanır, Güne başla deyince plan uyanma saatine kaydırılır. Her değişiklik bildirilir ve 24 saat boyunca tek dokunuşla geri alınır. Yalnızca görev blokları değişir; diğer takvim etkinliklerine dokunulmaz."],
              ] as const
            ).map(([v, title, desc]) => (
              <label key={v} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${form.planMode === v ? "border-violet-500 bg-violet-500/5" : "border-theme"}`}>
                <input type="radio" name="planMode" className="mt-1" checked={form.planMode === v} onChange={() => set({ planMode: v })} />
                <span>
                  <span className="block text-sm font-medium">{title}</span>
                  <span className="muted block text-xs">{desc}</span>
                </span>
              </label>
            ))}
            <p className="muted text-xs">Değişikliklerden sonra aşağıdan Kaydet&apos;e bas.</p>
          </section>

          {/* Gün ve sabit iskelet */}
          <section className="card space-y-4">
            <div>
              <h2 className="font-semibold">Gün ve sabit iskelet</h2>
              <p className="muted text-xs">
                &quot;Güne başla&quot; düğmesine basınca o günün planı uyandığın andan başlar. Ders programındaki dersler (dönem içinde) ve aşağıdaki iş/mesai
                saatleri otomatik dolu sayılır; uyku planlama penceresinin dışında kalır.
              </p>
            </div>
            <Field label="Güne başladıktan sonra kaç saat planlansın">
              <Num value={form.wakeHours ?? 16} min={6} max={22} onChange={(v) => set({ wakeHours: v })} />
            </Field>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="Genel yatış saati">
                <input type="time" className="input py-1.5" value={form.sleep?.bedtime ?? "23:30"} onChange={(e) => set({ sleep: { ...(form.sleep ?? { wake: "08:00", bedtime: "23:30" }), bedtime: e.target.value } })} />
              </Field>
              <Field label="Genel uyanma saati">
                <input type="time" className="input py-1.5" value={form.sleep?.wake ?? "08:00"} onChange={(e) => set({ sleep: { ...(form.sleep ?? { wake: "08:00", bedtime: "23:30" }), wake: e.target.value } })} />
              </Field>
              <Field label="İşe yol (dk)">
                <Num value={form.travelWorkMin ?? 0} min={0} max={180} onChange={(v) => set({ travelWorkMin: v })} />
              </Field>
              <Field label="Okula yol (dk)">
                <Num value={form.travelSchoolMin ?? 0} min={0} max={180} onChange={(v) => set({ travelSchoolMin: v })} />
              </Field>
              <Field label="Uzun mola (dk)">
                <Num value={form.longBreakMin ?? 15} min={5} max={60} onChange={(v) => set({ longBreakMin: v })} />
              </Field>
            </div>
            <Field label="Şehir (çıkış saatinde yağış uyarısı için)">
              <input className="input" placeholder="ör. Ankara" value={form.city ?? ""} onChange={(e) => set({ city: e.target.value })} />
            </Field>
            <p className="muted text-xs">
              Uyku saati son 4 haftanın aynı gün kayıtlarından öğrenilir; yeterli kayıt yoksa buradaki saatler kullanılır. Yatmadan 30 dk önce planlama durur.
            </p>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={Boolean(form.jobBlock)}
                onChange={(e) => set({ jobBlock: e.target.checked ? { days: "12345", start: "09:00", end: "17:00" } : null })}
              />
              Her hafta tekrarlayan iş / mesai saatim var
            </label>
            {form.jobBlock && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                    const on = form.jobBlock!.days.includes(String(d));
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        className={on ? "btn-primary px-3 py-1 text-xs" : "btn-ghost px-3 py-1 text-xs"}
                        onClick={() => {
                          const days = on ? form.jobBlock!.days.replace(String(d), "") : form.jobBlock!.days + d;
                          set({ jobBlock: { ...form.jobBlock!, days } });
                        }}
                      >
                        {WEEKDAYS_SHORT[d]}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <input type="time" className="input max-w-32 py-1.5" value={form.jobBlock.start} onChange={(e) => set({ jobBlock: { ...form.jobBlock!, start: e.target.value } })} />
                  <span className="muted">–</span>
                  <input type="time" className="input max-w-32 py-1.5" value={form.jobBlock.end} onChange={(e) => set({ jobBlock: { ...form.jobBlock!, end: e.target.value } })} />
                  <span className="muted text-xs">Bitiş başlangıçtan önceyse (gece vardiyası) ertesi güne sarkar.</span>
                </div>
              </div>
            )}
            <div className="space-y-2">
              <p className="text-sm font-medium">Tek seferlik vardiyalar</p>
              {(form.shifts ?? []).map((v, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    className="input w-40 py-1.5"
                    value={v.date}
                    onChange={(e) => {
                      const next = [...(form.shifts ?? [])];
                      next[i] = { ...next[i], date: e.target.value };
                      set({ shifts: next });
                    }}
                  />
                  <input
                    type="time"
                    className="input w-28 py-1.5"
                    value={v.start}
                    onChange={(e) => {
                      const next = [...(form.shifts ?? [])];
                      next[i] = { ...next[i], start: e.target.value };
                      set({ shifts: next });
                    }}
                  />
                  <span className="muted">–</span>
                  <input
                    type="time"
                    className="input w-28 py-1.5"
                    value={v.end}
                    onChange={(e) => {
                      const next = [...(form.shifts ?? [])];
                      next[i] = { ...next[i], end: e.target.value };
                      set({ shifts: next });
                    }}
                  />
                  <button type="button" className="btn-danger px-3 py-1 text-xs" onClick={() => set({ shifts: (form.shifts ?? []).filter((_, j) => j !== i) })}>
                    Sil
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn-ghost text-xs"
                onClick={() => set({ shifts: [...(form.shifts ?? []), { date: new Date().toISOString().slice(0, 10), start: "18:00", end: "22:00" }] })}
              >
                Vardiya ekle
              </button>
              <p className="muted text-xs">Google Takvim&apos;de adında &quot;İş&quot; veya &quot;Vardiya&quot; geçen etkinlikler de vardiya sayılır.</p>
            </div>
          </section>

          {/* Takvim */}
          <section className="card space-y-4">
            <h2 className="font-semibold">Takvim ve hatırlatıcılar</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label="Varsayılan etkinlik süresi (dk)">
                <Num value={form.defaultDuration} min={5} max={480} onChange={(v) => set({ defaultDuration: v })} />
              </Field>
              <Field label="Hatırlatma (dk önce)">
                <Num value={form.reminderMin} min={0} max={1440} onChange={(v) => set({ reminderMin: v })} />
              </Field>
              <Field label="Haftanın ilk günü">
                <select className="input" value={form.weekStart} onChange={(e) => set({ weekStart: Number(e.target.value) })}>
                  <option value={1}>Pazartesi</option>
                  <option value={0}>Pazar</option>
                </select>
              </Field>
              <Field label="Saat dilimi">
                <input className="input" value={form.timeZone} readOnly disabled title="APP_TIMEZONE ortam değişkeniyle ayarlanır" />
              </Field>
            </div>
          </section>

          <div id="bildirimler" className="scroll-mt-4">
            <PushCard notify={form.notify} onChange={(notify) => set({ notify })} />
          </div>

          <AccountsCard />

          <CaptureCard />

          {/* Pomodoro */}
          <section className="card space-y-4">
            <h2 className="font-semibold">Odak (Pomodoro)</h2>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Odak (dk)">
                <Num value={form.pomodoroFocus} min={5} max={120} onChange={(v) => set({ pomodoroFocus: v })} />
              </Field>
              <Field label="Kısa mola (dk)">
                <Num value={form.pomodoroBreak} min={1} max={60} onChange={(v) => set({ pomodoroBreak: v })} />
              </Field>
              <Field label="Uzun mola (dk)">
                <Num value={form.pomodoroLong} min={1} max={60} onChange={(v) => set({ pomodoroLong: v })} />
              </Field>
            </div>
          </section>

          <div className="flex flex-wrap justify-between gap-2">
            <a href="/api/export" className="btn-ghost">
              <Download size={16} /> Verileri yedekle (JSON)
            </a>
            <button className="btn-primary" onClick={save}>
              Ayarları kaydet
            </button>
          </div>
        </>
      )}

      <section className="card space-y-1 text-sm">
        <h2 className="font-semibold">Hakkında</h2>
        <p className="muted">
          Arayüz bileşenleri:{" "}
          <a href="https://rareui.com" target="_blank" rel="noreferrer" className="font-medium text-brand-600 underline">
            Rare UI
          </a>
        </p>
      </section>
    </div>
  );
}

/** Hesaplar: giriş yapılan kullanıcı, ikinci hesabı ekleme ve çıkış. */
function AccountsCard() {
  const who = useApi<{ me: string; users: { id: string; username: string; display_name: string }[] }>("/api/kullanicilar");
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ displayName: "", username: "", password: "" });
  const [busy, setBusy] = useState(false);
  const users = who.data?.users ?? [];

  const add = async () => {
    setBusy(true);
    try {
      await api("/api/kullanicilar", { body: f });
      toast("Kullanıcı eklendi", "success");
      setF({ displayName: "", username: "", password: "" });
      setOpen(false);
      who.reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const logout = async (all = false) => {
    await fetch(`/api/giris${all ? "?all=1" : ""}`, { method: "DELETE" });
    window.location.href = "/giris";
  };
  const [pw, setPw] = useState<{ currentPassword: string; newPassword: string } | null>(null);
  const changePw = async () => {
    if (!pw) return;
    setBusy(true);
    try {
      await api("/api/kullanicilar", { method: "PATCH", body: pw });
      toast("Şifre değişti; diğer cihazlardaki oturumlar kapandı", "success");
      setPw(null);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card space-y-3">
      <h2 className="font-semibold">Hesaplar</h2>
      <p className="muted text-xs">Her kişinin görevleri, takvimi, ayarları ve istatistikleri kendine özeldir. Yalnızca ortak olarak işaretlenen projeler ikinizde de görünür.</p>
      <ul className="space-y-1 text-sm">
        {users.map((u) => (
          <li key={u.id}>
            <b>{u.display_name}</b> <span className="muted">@{u.username}{u.id === who.data?.me ? " · sen" : ""}</span>
          </li>
        ))}
      </ul>
      {open && (
        <div className="grid gap-2 sm:grid-cols-3">
          <input className="input" placeholder="Görünen ad (ör. Esma)" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
          <input className="input" placeholder="Kullanıcı adı" autoCapitalize="none" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
          <input className="input" type="password" placeholder="Şifre (en az 10)" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {users.length < 2 &&
          (open ? (
            <button className="btn-primary" disabled={busy || !f.username || !f.password} onClick={add}>
              Kullanıcıyı ekle
            </button>
          ) : (
            <button className="btn-ghost" onClick={() => setOpen(true)}>
              <Plus size={16} /> Kullanıcı ekle
            </button>
          ))}
        <button className="btn-ghost" onClick={() => logout()}>
          <LogOut size={16} /> Çıkış yap
        </button>
        <button className="btn-ghost" onClick={() => logout(true)}>
          <LogOut size={16} /> Tüm oturumları kapat
        </button>
        {!pw && (
          <button className="btn-ghost" onClick={() => setPw({ currentPassword: "", newPassword: "" })}>
            Şifreyi değiştir
          </button>
        )}
      </div>
      {pw && (
        <div className="grid gap-2 sm:grid-cols-3">
          <input className="input" type="password" placeholder="Mevcut şifre" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
          <input className="input" type="password" placeholder="Yeni şifre (en az 10)" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
          <button className="btn-primary" disabled={busy || !pw.currentPassword || !pw.newPassword} onClick={changePw}>
            Şifreyi kaydet
          </button>
        </div>
      )}
    </section>
  );
}

const CAL_COLORS = ["#7c3aed", "#3f51b5", "#0b8043", "#039be5", "#e67c73", "#f4511e", "#f6bf26", "#616161"];

/** Yalnızca planlayıcıda duran takvimler: Google'a hiç gönderilmez. */
function LocalCalendars({ calendars, onChange }: { calendars: CalendarRow[]; onChange: (list: CalendarRow[]) => void }) {
  const local = calendars.filter((c) => c.id.startsWith("local:"));
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const call = async (url: string, method: string, body?: unknown) => {
    setBusy(true);
    try {
      onChange(await api<CalendarRow[]>(url, { method, body }));
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const add = async () => {
    if (!name.trim()) return;
    await call("/api/calendars", "POST", { summary: name, color: CAL_COLORS[local.length % CAL_COLORS.length] });
    setName("");
  };
  return (
    <section className="card space-y-4">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
          <Layers size={20} />
        </span>
        <div>
          <h2 className="font-semibold">Planlayıcı takvimleri</h2>
          <p className="muted text-xs">Sadece bu uygulamada durur; Google'a hiç gönderilmez. Ders programı, kurslar ve kişisel planın için.</p>
        </div>
      </div>
      <ul className="space-y-2">
        {local.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-theme p-2">
            <label className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg" title="Rengi değiştir">
              <span className="absolute inset-0" style={{ background: c.color }} />
              <input
                type="color"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                value={c.color}
                onChange={(e) => call(`/api/calendars/${encodeURIComponent(c.id)}`, "PATCH", { color: e.target.value })}
                aria-label={`${c.summary} rengi`}
              />
            </label>
            <input
              className="input min-w-0 flex-1"
              defaultValue={c.summary}
              aria-label="Takvim adı"
              onBlur={(e) => e.target.value.trim() && e.target.value !== c.summary && call(`/api/calendars/${encodeURIComponent(c.id)}`, "PATCH", { summary: e.target.value })}
            />
            <button
              className="btn-danger h-10 w-10 p-0"
              disabled={busy}
              aria-label={`${c.summary} takvimini sil`}
              onClick={() => confirm(`"${c.summary}" takvimi ve içindeki tüm etkinlikler silinsin mi?`) && call(`/api/calendars/${encodeURIComponent(c.id)}`, "DELETE")}
            >
              <Trash2 size={16} />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input className="input" placeholder="Yeni takvim adı (ör. Spor, Kulüp)" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <button className="btn-primary shrink-0" onClick={add} disabled={busy || !name.trim()}>
          <Plus size={16} /> Ekle
        </button>
      </div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

function Num({ value, onChange, min, max }: { value: number; onChange: (v: number) => void; min: number; max: number }) {
  return (
    <input
      type="number"
      className="input"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || min)))}
    />
  );
}
