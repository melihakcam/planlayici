/*
 * Rare UI (https://rareui.com) - theme-selector bileşeninden uyarlandı.
 * Copyright (c) 2026 Swami Malode. Lisans: MIT + Commons Clause + Attribution.
 * Değişiklikler: uygulamanın 4 teması (açık/koyu önizleme), ızgara yerleşimi, Türkçe etiketler, uygulama renkleri.
 */
"use client";

import { useRef, type KeyboardEvent } from "react";

export type ThemeOption = { value: string; label: string; accent: readonly string[]; bg: string; panel: string; muted: string };

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
const bar = "block h-[5cqw] rounded-full";

function Preview({ t }: { t: ThemeOption }) {
  return (
    <span aria-hidden className="@container absolute inset-0 overflow-hidden rounded-xl" style={{ background: t.bg }}>
      <span className="absolute -bottom-[8cqw] -right-[8cqw] left-[12cqw] top-[12cqw] flex overflow-hidden rounded-tl-[7cqw] shadow-[0_2px_10px_rgba(0,0,0,0.18)]" style={{ background: t.panel }}>
        <span className="flex w-[28cqw] shrink-0 flex-col gap-[4cqw] p-[5cqw]">
          <span className={bar} style={{ background: t.accent[0] }} />
          <span className={bar} style={{ background: t.muted }} />
          <span className={`${bar} w-3/4`} style={{ background: t.muted }} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[4cqw] p-[5cqw]">
          <span className="h-[17cqw] rounded-[4cqw]" style={{ background: `linear-gradient(120deg, ${t.accent.join(", ")})` }} />
          <span className="h-[20cqw] rounded-[4cqw]" style={{ background: t.muted }} />
        </span>
      </span>
    </span>
  );
}

/** Tema seçici: küçük pencere önizlemeli radyo grubu; ok tuşlarıyla gezilir. */
export default function ThemeSelector({ themes, value, onChange }: { themes: ThemeOption[]; value: string; onChange: (v: string) => void }) {
  const items = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const step = STEPS[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (i + step + themes.length) % themes.length;
    items.current[next]?.focus();
    onChange(themes[next].value);
  };

  return (
    <div role="radiogroup" aria-label="Renk teması" data-slot="theme-selector" className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      {themes.map((t, i) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            ref={(el) => {
              items.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className="group flex min-w-0 flex-col items-center gap-2 rounded-xl"
          >
            <span className="relative block aspect-[4/3] w-full transition-transform duration-150 group-active:scale-95">
              <Preview t={t} />
              <span
                className={`pointer-events-none absolute -inset-1 rounded-2xl border-2 transition-colors ${on ? "border-[var(--primary)]" : "border-transparent group-hover:border-[var(--border)]"}`}
              />
            </span>
            <span className={`text-xs ${on ? "font-bold" : "muted font-medium"}`}>
              {on ? "✓ " : ""}
              {t.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
