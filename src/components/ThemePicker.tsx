"use client";

import { Check, Monitor, Moon, Palette, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { applyTheme, syncThemeColor, THEMES, type ThemeId } from "@/lib/tema";

type Mode = "sistem" | "acik" | "koyu";

const MODES: { id: Mode; label: string; icon: typeof Sun }[] = [
  { id: "sistem", label: "Sistem", icon: Monitor },
  { id: "acik", label: "Açık", icon: Sun },
  { id: "koyu", label: "Koyu", icon: Moon },
];

function readMode(): Mode {
  try {
    const t = localStorage.getItem("theme");
    return t === "dark" ? "koyu" : t === "light" ? "acik" : "sistem";
  } catch {
    return "sistem";
  }
}

/** Renk teması ve açık/koyu mod seçimi. Seçim anında uygulanır (canlı önizleme), temayı kullanıcı hesabına da kaydeder. */
export default function ThemePicker({ theme, onPick }: { theme: ThemeId; onPick: (id: ThemeId) => void }) {
  const [mode, setMode] = useState<Mode>("sistem");
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setMode(readMode());
    const el = document.documentElement;
    const read = () => setDark(el.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);

  const pickMode = (m: Mode) => {
    setMode(m);
    try {
      if (m === "sistem") localStorage.removeItem("theme");
      else localStorage.setItem("theme", m === "koyu" ? "dark" : "light");
    } catch {}
    const isDark = m === "koyu" || (m === "sistem" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", isDark);
    syncThemeColor();
  };

  return (
    <section className="card space-y-4">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/15">
          <Palette size={20} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Görünüm</h2>
          <p className="muted text-xs">Renk temasını seç; uygulama anında değişir ve hesabına kaydedilir.</p>
        </div>
      </div>

      <div role="radiogroup" aria-label="Renk teması" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {THEMES.map((t) => {
          const on = t.id === theme;
          const c = dark ? t.dark : t.light;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                applyTheme(t.id);
                onPick(t.id);
              }}
              className={`group relative overflow-hidden rounded-2xl border-2 p-2 text-left transition duration-150 hover:-translate-y-0.5 ${on ? "border-[var(--primary)] shadow-md" : "border-theme"}`}
              style={{ background: dark ? t.bg[1] : t.bg[0] }}
            >
              <span className="block h-12 rounded-xl" style={{ background: `linear-gradient(120deg, ${c[0]}, ${c[1]} 60%, ${c[2]})` }} aria-hidden />
              <span className="mt-2 flex items-center gap-1" aria-hidden>
                {c.map((x) => (
                  <span key={x} className="h-3 w-3 rounded-full ring-1 ring-black/10" style={{ background: x }} />
                ))}
                <span className="ml-auto h-2 w-8 rounded-full" style={{ background: dark ? "#334155" : "#e2e8f0" }} />
              </span>
              <span className="mt-1.5 flex items-center justify-between text-sm font-semibold" style={{ color: dark ? "#e2e8f0" : "#0f172a" }}>
                {t.name}
                {on && <Check size={16} style={{ color: c[0] }} aria-label="Seçili" />}
              </span>
            </button>
          );
        })}
      </div>

      <div>
        <p className="label">Açık / koyu</p>
        <div className="inline-flex gap-1 rounded-xl bg-black/5 p-1 dark:bg-white/5" role="radiogroup" aria-label="Açık ya da koyu mod">
          {MODES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={mode === id}
              onClick={() => pickMode(id)}
              className={`flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1 text-sm font-medium ${mode === id ? "panel shadow-sm" : "muted"}`}
            >
              <Icon size={15} aria-hidden /> {label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
