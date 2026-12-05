/*
 * Rare UI (https://rareui.com) - emoji-reaction bileşeninden uyarlandı.
 * Copyright (c) 2026 Swami Malode. Lisans: MIT + Commons Clause + Attribution.
 * Değişiklikler: react-apple-emojis ve radix-slot çıkarıldı (cihazın kendi emojileri, dış istek yok), açılır balon
 * yerine hep görünür 5'li ruh hali seçimi, Türkçe etiketler.
 */
"use client";

import { useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { AnimatePresence, m } from "../motion";

const MOODS = [
  { value: 1, emoji: "😞", label: "Çok kötü" },
  { value: 2, emoji: "😕", label: "Kötü" },
  { value: 3, emoji: "😐", label: "İdare eder" },
  { value: 4, emoji: "🙂", label: "İyi" },
  { value: 5, emoji: "😄", label: "Harika" },
];

type Particle = { id: number; mood: number; dx: number; rise: number; tilt: number };

/** Ruh hali seçimi: seçilen emojiden küçük kopyalar yükselir. */
export default function EmojiReaction({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const reduced = useReducedMotion() ?? false;
  const [particles, setParticles] = useState<Particle[]>([]);
  const seq = useRef(0);

  const pick = (v: number) => {
    const next = value === v ? null : v;
    onChange(next);
    if (reduced || next === null) return;
    setParticles(
      Array.from({ length: 5 }, (_, i) => ({ id: ++seq.current, mood: v, dx: (i - 2) * 11 + Math.random() * 8 - 4, rise: 50 + Math.random() * 40, tilt: Math.random() * 30 - 15 })),
    );
  };

  return (
    <div role="group" aria-label="Bugün nasıl geçti?" data-slot="emoji-reaction" className="surface-2 flex w-full max-w-xs justify-between rounded-full p-1">
      {MOODS.map((mood) => (
        <span key={mood.value} className="relative">
          <m.button
            type="button"
            aria-label={mood.label}
            title={mood.label}
            aria-pressed={value === mood.value}
            onClick={() => pick(mood.value)}
            whileHover={reduced ? undefined : { scale: 1.18, y: -3 }}
            whileTap={reduced ? undefined : { scale: 0.88 }}
            className={`grid h-11 w-11 place-items-center rounded-full text-2xl leading-none ${value === mood.value ? "panel shadow-md ring-2 ring-[var(--primary)]" : value ? "opacity-55" : ""}`}
          >
            <span aria-hidden>{mood.emoji}</span>
          </m.button>
          <AnimatePresence>
            {particles
              .filter((p) => p.mood === mood.value)
              .map((p) => (
                <m.span
                  key={p.id}
                  aria-hidden
                  className="pointer-events-none absolute left-2.5 top-2 text-lg"
                  initial={{ opacity: 1, x: 0, y: 0, scale: 0.6, rotate: 0 }}
                  animate={{ opacity: 0, x: p.dx, y: -p.rise, scale: 1, rotate: p.tilt }}
                  transition={{ duration: 0.9, ease: "easeOut" }}
                  onAnimationComplete={() => setParticles((l) => l.filter((x) => x.id !== p.id))}
                >
                  {mood.emoji}
                </m.span>
              ))}
          </AnimatePresence>
        </span>
      ))}
    </div>
  );
}
