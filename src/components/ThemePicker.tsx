"use client";

import { Monitor, Moon, Palette, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { applyTheme, syncThemeColor, THEMES, type ThemeId } from "@/lib/tema";
import ThemeSelector from "./rare/theme-selector";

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

      <ThemeSelector
        themes={THEMES.map((t) => ({
          value: t.id,
          label: t.name,
          accent: dark ? t.dark : t.light,
          bg: dark ? t.bg[1] : t.bg[0],
          panel: dark ? "#111827" : "#ffffff",
          muted: dark ? "#273449" : "#e2e8f0",
        }))}
        value={theme}
        onChange={(id) => {
          applyTheme(id as ThemeId);
          onPick(id as ThemeId);
        }}
      />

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
              className={`flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-1 text-sm font-medium ${mode === id ? "panel shadow-sm" : "muted"}`}
            >
              <Icon size={15} aria-hidden /> {label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
