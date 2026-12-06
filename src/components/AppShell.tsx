"use client";

import {
  AlertCircle,
  CalendarCheck2,
  CalendarDays,
  CheckSquare,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Sun,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, useApi } from "@/lib/client";
import type { EventRow, ProjectStats } from "@/lib/types";
import type { User } from "@/lib/users";
import HizliEkle from "./HizliEkle";
import IlkKurulum from "./IlkKurulum";
import AltSekmeler from "./yeni/AltSekmeler";
import { bolumu } from "@/lib/bolumler";
import { clearQueue, flushQueue, onPending, pendingCount } from "@/lib/capture";
import { emitChanged, onChanged, toast } from "./toast";
import ToasterHost from "./ToasterHost";
import UndoToasts from "./UndoToasts";
import BounceSidebar from "./rare/bounce-sidebar";
import { MotionProvider, PageTransition } from "./motion";
import { applyTheme, isThemeId, restoreTheme, syncThemeColor } from "@/lib/tema";

type NavItem = { href: string; label: string; icon: typeof Sun };
const NAV: NavItem[] = [
  { href: "/", label: "Bugün", icon: Sun },
  { href: "/takvim", label: "Takvim", icon: CalendarDays },
  { href: "/gorevler", label: "Görevler", icon: CheckSquare },
  { href: "/ben", label: "Ben", icon: UserRound },
];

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
  // Hidrasyon uyuşmazlığında React <html>'i sunucudaki hâliyle yeniden kurar; seçili tema geri yazılır.
  useLayoutEffect(restoreTheme, []);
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
  const notified = useRef(new Set<string>());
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

  // Ekle sayfası: her sayfada + düğmesi, N / Ctrl+K kısayolu, PWA kısayolları (?ekle=1, ?ekle=etkinlik)
  const [ekle, setEkle] = useState<"" | "genel" | "etkinlik">("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.has("ekle") || q.has("yakala")) {
      setEkle(q.get("ekle") === "etkinlik" ? "etkinlik" : "genel");
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setEkle("genel");
        return;
      }
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable=true]") || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setEkle("genel");
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const bolum = bolumu(path);

  // Telefonda üst çubuk aşağı kaydırınca gizlenir, yukarı kaydırınca geri gelir
  const [barGizli, setBarGizli] = useState(false);
  useEffect(() => {
    let son = window.scrollY;
    const h = () => {
      const y = window.scrollY;
      if (Math.abs(y - son) < 8) return;
      setBarGizli(y > son && y > 60);
      son = y;
    };
    window.addEventListener("scroll", h, { passive: true });
    return () => window.removeEventListener("scroll", h);
  }, []);

  return (
    <div className="vivid zemin flex min-h-dvh">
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
        <BounceSidebar active={bolum.yol}>
          {(link) => (
            <>
              <nav className="mt-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto" aria-label="Ana menü">
                {NAV.map((n) => link(n.href === "/gorevler" ? { ...n, badge: inboxN } : n))}
                <button onClick={() => setEkle("genel")} className="btn-primary mt-3 min-h-11 justify-center">
                  <Plus size={18} aria-hidden /> Ekle
                </button>
              </nav>
            </>
          )}
        </BounceSidebar>
        <div className="space-y-1 pt-1">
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

      <main id="icerik" className="min-w-0 flex-1 px-4 pb-[calc(12rem+env(safe-area-inset-bottom))] pt-4 md:px-8 md:pb-36 md:pt-6">
        <div className="sayfa-genis">
        {/* Mobil üst çubuk: aşağı kaydırınca gizlenir */}
        <div className={`sticky top-0 z-30 -mx-4 mb-2 flex h-11 items-center justify-between px-4 transition-transform duration-200 md:hidden ${barGizli ? "-translate-y-full" : ""}`}>
          <Link href="/" className="flex items-center gap-2">
            <span className="hero-gradient grid h-7 w-7 place-items-center rounded-lg text-white">
              <CalendarCheck2 size={15} />
            </span>
            <span className="text-base font-extrabold tracking-tight">Planlayıcı</span>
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
        {bolum.sekmeler.length > 0 && bolum.sekmeGoster !== false && (
          <nav className="mx-auto mb-4 flex max-w-2xl gap-1 overflow-x-auto" aria-label={`${bolum.ad} sekmeleri`}>
            {bolum.sekmeler.map((s) => (
              <Link
                key={s.yol}
                href={s.yol}
                aria-current={path === s.yol ? "page" : undefined}
                className={`flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-medium ${path === s.yol ? "bg-[var(--primary-soft)] text-brand-700 dark:text-brand-100" : "muted"}`}
              >
                {s.ad}
                {s.yol === "/gelen-kutusu" && inboxN > 0 ? ` (${inboxN})` : ""}
              </Link>
            ))}
            {bolum.id === "ben" && (
              <button onClick={logout} className="muted flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-medium">
                Çıkış
              </button>
            )}
          </nav>
        )}
        <PageTransition id={path}>{children}</PageTransition>
        </div>
      </main>

      <div className="md:hidden">
        <AltSekmeler aktif={bolum.id} onEkle={() => setEkle("genel")} sabit />
      </div>

      {pending > 0 && (
        <span className="fixed bottom-[calc(8.5rem+env(safe-area-inset-bottom))] right-4 z-30 rounded-full bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white shadow md:bottom-24 md:right-6" role="status">
          {pending} bekliyor
        </span>
      )}
      <HizliEkle acik={ekle !== ""} etkinlik={ekle === "etkinlik"} onKapat={() => setEkle("")} />
      {/* Programım boşsa ve kurulum atlanmadıysa ilk açılışta, hangi sayfadan girilirse girilsin */}
      <IlkKurulum />

      <ToasterHost raised={pending > 0} />
      <UndoToasts />
    </div>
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
