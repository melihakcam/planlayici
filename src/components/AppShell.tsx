"use client";

import {
  AlertCircle,
  BarChart3,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  Info,
  CalendarRange,
  CheckSquare,
  Flame,
  FolderKanban,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  Plug,
  LogOut,
  Moon,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  Sunrise,
  Timer,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, useApi } from "@/lib/client";
import type { EventRow, ProjectStats } from "@/lib/types";
import type { User } from "@/lib/users";
import Modal from "./Modal";
import CaptureForm from "./CaptureForm";
import { clearQueue, flushQueue, onPending, pendingCount } from "@/lib/capture";
import { emitChanged, onChanged, toast, type ToastKind } from "./toast";
import { MotionProvider, PageTransition } from "./motion";
import { applyTheme, isThemeId, syncThemeColor } from "@/lib/tema";

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard };
const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Plan",
    items: [
      { href: "/", label: "Bugün", icon: LayoutDashboard },
      { href: "/gelen-kutusu", label: "Gelen kutusu", icon: Inbox },
      { href: "/planla", label: "Planla", icon: Sunrise },
      { href: "/takvim", label: "Takvim", icon: CalendarDays },
      { href: "/gorevler", label: "Görevler", icon: CheckSquare },
      { href: "/projeler", label: "Projeler", icon: FolderKanban },
      { href: "/ders-programi", label: "Ders programı", icon: GraduationCap },
    ],
  },
  {
    title: "Gelişim",
    items: [
      { href: "/odak", label: "Odak", icon: Timer },
      { href: "/aliskanliklar", label: "Alışkanlıklar", icon: Flame },
      { href: "/haftalik", label: "Haftalık", icon: CalendarRange },
      { href: "/istatistik", label: "İstatistik", icon: BarChart3 },
    ],
  },
];
const CONNECTIONS_NAV: NavItem = { href: "/baglantilar", label: "Bağlantılar", icon: Plug };
const SETTINGS_NAV: NavItem = { href: "/ayarlar", label: "Ayarlar", icon: Settings };
const NAV: NavItem[] = [...NAV_GROUPS.flatMap((g) => g.items), CONNECTIONS_NAV, SETTINGS_NAV];
/** Mobil alt menü: en sık kullanılanlar (≤ 5 öğe kuralı: 4 + Daha) */
const MOBILE_MAIN = ["/", "/planla", "/gorevler", "/projeler"];

type GoogleStatus = {
  connected: boolean;
  needsReconnect?: boolean;
  email: string | null;
  lastSync: string | null;
  lastError: string | null;
};

const SYNC_EVERY_MS = 5 * 60_000;

export default function AppShell({ children }: { children: React.ReactNode }) {
  // Giriş sayfasında menü, senkron ve bildirimler çalışmaz.
  const p0 = usePathname();
  if (p0 === "/giris" || p0 === "/gizlilik")
    return (
      <MotionProvider>
        <main className="px-4">{children}</main>
      </MotionProvider>
    );
  return (
    <MotionProvider>
      <Shell>{children}</Shell>
    </MotionProvider>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [dark, setDark] = useState(false);
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [toasts, setToasts] = useState<{ id: number; message: string; kind: ToastKind }[]>([]);
  const notified = useRef(new Set<string>());
  const [moreOpen, setMoreOpen] = useState(false);
  const [inboxN, setInboxN] = useState(0);
  const [pending, setPending] = useState(0);
  const who = useApi<{ me: string; users: User[] }>("/api/kullanicilar");
  const meName = who.data?.users.find((u) => u.id === who.data?.me)?.display_name;

  const logout = async () => {
    await flushQueue();
    clearQueue();
    await fetch("/api/giris", { method: "DELETE" }).catch(() => {});
    window.location.href = "/giris";
  };

  useEffect(() => setMoreOpen(false), [path]);

  useEffect(() => {
    const el = document.documentElement;
    const read = () => setDark(el.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {}
    syncThemeColor();
  };

  // Kullanıcının kayıtlı teması (başka cihazda seçilmiş olabilir) açılışta uygulanır
  useEffect(() => {
    api<{ theme?: string }>("/api/settings")
      .then((s) => {
        if (isThemeId(s.theme) && s.theme !== document.documentElement.getAttribute("data-theme")) applyTheme(s.theme);
      })
      .catch(() => {});
  }, []);

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await api<GoogleStatus>("/api/google"));
    } catch {}
  }, []);

  const sync = useCallback(
    async (manual = false) => {
      setSyncing(true);
      try {
        await api("/api/google", { method: "POST" });
        emitChanged();
        if (manual) toast("Google Takvim ile senkronize edildi", "success");
      } catch (e) {
        if (manual) toast((e as Error).message, "error");
      } finally {
        setSyncing(false);
        loadStatus();
      }
    },
    [loadStatus],
  );

  // Toast dinleyicisi
  useEffect(() => {
    const h = (e: Event) => {
      const { message, kind } = (e as CustomEvent).detail;
      const id = Date.now() + Math.random();
      setToasts((t) => [...t, { id, message, kind }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
    };
    window.addEventListener("planlayici:toast", h);
    return () => window.removeEventListener("planlayici:toast", h);
  }, []);

  // Açılışta ve periyodik olarak senkronize et
  useEffect(() => {
    loadStatus().then(() => {});
    const t = setInterval(() => {
      if (document.visibilityState === "visible") sync(false);
    }, SYNC_EVERY_MS);
    return () => clearInterval(t);
  }, [loadStatus, sync]);

  useEffect(() => {
    if (status?.connected && !status.lastSync) sync(false);
    else if (status?.connected && status.lastSync && Date.now() - Date.parse(status.lastSync) > 2 * 60_000) sync(false);
    // yalnızca ilk durum yüklemesinde
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status?.connected]);

  // Etkinlik hatırlatıcıları (tarayıcı bildirimi)
  useEffect(() => {
    let reminderDefault = 10;
    api<{ reminderMin: number }>("/api/settings").then((s) => (reminderDefault = s.reminderMin)).catch(() => {});
    const check = async () => {
      try {
        const now = Date.now();
        const evs = await api<EventRow[]>(
          `/api/events?start=${new Date(now).toISOString()}&end=${new Date(now + 3 * 3600_000).toISOString()}`,
        );
        for (const e of evs) {
          if (e.all_day || e.start_ms < now) continue;
          const rem = (e.reminder_min ?? reminderDefault) * 60_000;
          const key = `${e.id}:${e.start_ms}`;
          if (now >= e.start_ms - rem && !notified.current.has(key)) {
            notified.current.add(key);
            const mins = Math.max(0, Math.round((e.start_ms - now) / 60_000));
            const msg = `${mins} dakika sonra başlıyor${e.location ? ` · ${e.location}` : ""}`;
            // Telefon bildirimi sunucudan ayrıca gelir; uygulama açıkken yalnızca ekranda göster
            toast(`Hatırlatma: ${e.title} — ${msg}`);
          }
        }
      } catch {}
    };
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, []);

  // Kayan işler için yeniden plan önerisi (ayarlardan açılırsa hatırlatır): takvim kendiliğinden değişmez,
  // öneri Bugün ekranında onay bekler.
  useEffect(() => {
    const run = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const s = await api<{ autoReschedule: boolean }>("/api/settings");
        if (!s.autoReschedule) return;
        const r = await api<{ moved: number }>("/api/schedule", { body: { catchUp: true } });
        const key = `yeniplan:${r.moved}`;
        if (r.moved && sessionStorage.getItem("yeniplan-bildirildi") !== key) {
          sessionStorage.setItem("yeniplan-bildirildi", key);
          toast("Gün kaydı: yeni plan önerisi Bugün ekranında seni bekliyor", "info");
        }
      } catch {}
    };
    const first = setTimeout(run, 15_000);
    const t = setInterval(run, 10 * 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);

  // Telefona kurulum (PWA): service worker yalnızca üretim derlemesinde kaydedilir
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  // Cihazlar arası senkron: odaklanınca ve görünürken 25 sn'de bir verileri yenile; bekleyen yakalamaları gönder
  const refreshInbox = useCallback(async () => {
    try {
      setInboxN((await api<unknown[]>("/api/inbox")).length);
    } catch {}
  }, []);
  useEffect(() => {
    setPending(pendingCount());
    const offPending = onPending(() => setPending(pendingCount()));
    const offChanged = onChanged(refreshInbox);
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      flushQueue();
      refreshInbox();
      emitChanged();
    };
    refreshInbox();
    flushQueue();
    const t = setInterval(refresh, 25_000);
    const online = () => flushQueue();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", online);
    return () => {
      offPending();
      offChanged();
      clearInterval(t);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", online);
    };
  }, [refreshInbox]);

  // Hızlı yakalama: her sayfada "+" düğmesi, N / Ctrl+K kısayolu, PWA "Not ekle" kısayolu (?yakala=1)
  const [captureOpen, setCaptureOpen] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("yakala")) {
      setCaptureOpen(true);
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCaptureOpen(true);
        return;
      }
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable=true]") || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setCaptureOpen(true);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const mobileMain = MOBILE_MAIN.map((h) => NAV.find((n) => n.href === h)!);
  const mobileMore = NAV.filter((n) => !MOBILE_MAIN.includes(n.href));

  const navLink = ({ href, label, icon: Icon }: NavItem) => {
    const active = isActive(href);
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={`group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition duration-150 ${
          active ? "bg-[var(--primary-soft)] text-brand-700 dark:text-brand-200" : "muted hover:bg-black/[0.04] hover:text-[var(--text)] dark:hover:bg-white/[0.05]"
        }`}
      >
        {active && <span className="hero-gradient absolute inset-y-2 left-0 w-1 rounded-r-full" aria-hidden />}
        <Icon size={18} strokeWidth={active ? 2.25 : 2} />
        {label}
        {href === "/gelen-kutusu" && inboxN > 0 && <span className="ml-auto rounded-full bg-brand-600 px-2 text-xs font-bold text-white">{inboxN}</span>}
      </Link>
    );
  };

  return (
    <div className="vivid flex min-h-dvh">
      {/* Arka planda yavaşça süzülen renk ışıkları (tüm sayfalar) */}
      <div className="vivid-bg" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <a href="#icerik" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-xl focus:bg-brand-600 focus:px-4 focus:py-2 focus:text-white">
        İçeriğe geç
      </a>

      {/* Masaüstü kenar çubuğu */}
      <aside className="glass sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r px-3 py-5 md:flex">
        <Link href="/" className="mb-5 flex items-center gap-2.5 px-2">
          <span className="hero-gradient grid h-9 w-9 place-items-center rounded-xl text-white shadow-md shadow-violet-600/30">
            <CalendarCheck2 size={19} />
          </span>
          <span className="text-lg font-extrabold tracking-tight">Planlayıcı</span>
        </Link>
        <nav className="mt-4 flex flex-1 flex-col gap-4 overflow-y-auto" aria-label="Ana menü">
          {NAV_GROUPS.map((g) => (
            <div key={g.title}>
              <p className="eyebrow muted mb-1 px-3">{g.title}</p>
              <div className="flex flex-col gap-0.5">{g.items.map(navLink)}</div>
            </div>
          ))}
        </nav>
        <div className="space-y-1 border-t border-theme pt-3">
          {navLink(CONNECTIONS_NAV)}
          {navLink(SETTINGS_NAV)}
          <GoogleBadge status={status} syncing={syncing} onSync={() => sync(true)} />
          <button onClick={toggleTheme} className="btn-ghost w-full justify-start border-0 font-medium">
            {dark ? <Sun size={16} /> : <Moon size={16} />}
            {dark ? "Açık tema" : "Koyu tema"}
          </button>
          <button onClick={logout} className="btn-ghost w-full justify-start border-0 font-medium" title="Çıkış yap">
            <LogOut size={16} />
            <span className="min-w-0 flex-1 truncate text-left">Çıkış{meName ? ` · ${meName}` : ""}</span>
          </button>
        </div>
      </aside>

      <main id="icerik" className="min-w-0 flex-1 px-4 pb-28 pt-4 md:px-8 md:pb-28 md:pt-6">
        {/* Mobil üst çubuk */}
        <div className="mb-4 flex items-center justify-between md:hidden">
          <Link href="/" className="flex items-center gap-2">
            <span className="hero-gradient grid h-8 w-8 place-items-center rounded-lg text-white">
              <CalendarCheck2 size={17} />
            </span>
            <span className="text-lg font-extrabold tracking-tight">Planlayıcı</span>
          </Link>
          <div className="flex items-center gap-1">
            {status?.connected && (
              <button onClick={() => sync(true)} className="btn-ghost h-11 w-11 border-0 p-0" aria-label="Google Takvim ile senkronize et">
                <RefreshCw size={18} className={syncing ? "animate-spin" : ""} />
              </button>
            )}
            <button onClick={toggleTheme} className="btn-ghost h-11 w-11 border-0 p-0" aria-label={dark ? "Açık temaya geç" : "Koyu temaya geç"}>
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </div>
        {status?.needsReconnect && (
          <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
            <AlertCircle size={18} className="shrink-0" />
            <span className="min-w-0 flex-1">Google Takvim bağlantısı koptu; etkinlikler senkronlanmıyor.</span>
            <a href="/api/google/connect" className="btn-primary">
              Yeniden bağlan
            </a>
          </div>
        )}
        <PageTransition id={path}>{children}</PageTransition>
      </main>

      {/* Mobil alt menü: 4 ana sayfa + "Daha" */}
      {moreOpen && (
        <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setMoreOpen(false)}>
          <div className="glass animate-rise absolute inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] grid grid-cols-3 gap-1 rounded-2xl border p-2 shadow-xl">
            {mobileMore.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl py-3 text-xs font-medium ${isActive(href) ? "bg-[var(--primary-soft)] text-brand-700 dark:text-brand-200" : "muted"}`}
              >
                <Icon size={20} />
                {label}
              </Link>
            ))}
            <button onClick={logout} className="muted flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl py-3 text-xs font-medium">
              <LogOut size={20} />
              Çıkış
            </button>
          </div>
        </div>
      )}
      <nav className="glass glass-solid fixed inset-x-0 bottom-0 z-40 flex border-t pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Alt menü">
        {mobileMain.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(href) ? "page" : undefined}
            className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              isActive(href) ? "text-brand-600 dark:text-brand-500" : "muted"
            }`}
          >
            <Icon size={21} strokeWidth={isActive(href) ? 2.4 : 2} />
            <span className="max-w-full truncate">{label}</span>
          </Link>
        ))}
        <button
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            moreOpen || mobileMore.some((n) => isActive(n.href)) ? "text-brand-600 dark:text-brand-500" : "muted"
          }`}
        >
          <MoreHorizontal size={21} />
          Daha
        </button>
      </nav>

      {/* Hızlı yakalama */}
      {path !== "/planla" && path !== "/odak" && (
        <button
          onClick={() => setCaptureOpen(true)}
          className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 grid h-14 w-14 place-items-center rounded-2xl hero-gradient glow text-white transition duration-150 hover:scale-105 active:scale-95 md:bottom-6 md:right-6"
          aria-label="Hızlı yakala (kısayol: N ya da Ctrl+K)"
          title="Hızlı yakala (N ya da Ctrl+K)"
        >
          <Plus size={26} />
        </button>
      )}
      {pending > 0 && (
        <span className="fixed bottom-[calc(8.5rem+env(safe-area-inset-bottom))] right-4 z-30 rounded-full bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white shadow md:bottom-24 md:right-6" role="status">
          {pending} bekliyor
        </span>
      )}
      <CaptureModal open={captureOpen} onClose={() => setCaptureOpen(false)} />

      <div
        className="pointer-events-none fixed left-1/2 top-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2"
        aria-live="polite"
        role="status"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`animate-rise flex items-start gap-2 rounded-2xl px-4 py-3 text-sm font-medium text-white shadow-lg ${
              t.kind === "error" ? "bg-red-600" : t.kind === "success" ? "bg-success-600" : "bg-slate-900 dark:bg-slate-700"
            }`}
          >
            {t.kind === "error" ? <AlertCircle size={18} className="mt-px shrink-0" /> : t.kind === "success" ? <CheckCircle2 size={18} className="mt-px shrink-0" /> : <Info size={18} className="mt-px shrink-0" />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Aklına geleni hemen yaz: gelen kutusuna düşer, sonra göreve çevrilir. */
function CaptureModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Hızlı yakala">
      <CaptureForm onDone={onClose} />
      <p className="muted mt-3 text-xs">
        Yazdığın her şey önce Gelen kutusuna düşer. <b>yarın akşam</b>, <b>cuma</b>, <b>15.10</b> · <b>45dk</b>, <b>2 saat</b> · <b>!1</b>–<b>!4</b> · <b>#proje</b> · <b>esma ile</b>.
      </p>
    </Modal>
  );
}

function GoogleBadge({ status, syncing, onSync }: { status: GoogleStatus | null; syncing: boolean; onSync: () => void }) {
  if (!status) return null;
  if (!status.connected && status.needsReconnect)
    return (
      <a href="/api/google/connect" className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-amber-700 hover:bg-black/5 dark:text-amber-300">
        <span className="h-2 w-2 rounded-full bg-amber-500" />
        Google bağlantısı koptu · Yeniden bağlan
      </a>
    );
  if (!status.connected)
    return (
      <Link href="/ayarlar" className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs muted hover:bg-black/5">
        <span className="h-2 w-2 rounded-full bg-gray-400" />
        Google Takvim bağlı değil
      </Link>
    );
  return (
    <button
      onClick={onSync}
      title={status.lastError ?? undefined}
      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-black/5 dark:hover:bg-white/5"
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${status.lastError ? "bg-amber-500" : "bg-emerald-500"}`} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{status.email}</span>
        <span className="muted">
          {syncing
            ? "Senkronize ediliyor…"
            : status.lastSync
              ? `Son senkron ${new Date(status.lastSync).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}`
              : "Henüz senkron yok"}
        </span>
      </span>
      <RefreshCw size={14} className={syncing ? "animate-spin" : ""} />
    </button>
  );
}
