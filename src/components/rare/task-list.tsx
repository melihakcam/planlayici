/*
 * Rare UI (https://rareui.com) - task-list bileşeninden uyarlandı.
 * Copyright (c) 2026 Swami Malode. Lisans: MIT + Commons Clause + Attribution.
 * Değişiklikler: yalnızca işaretleme (kesik halka → dolgu → tik) ve üstünü çizme animasyonu alındı; liste ve veri
 * modeli uygulamanın kendisinde kalır.
 */
"use client";

import type { ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { m } from "../motion";

const R = 11;
const DASH = `1 ${(2 * Math.PI * R) / 13 - 1}`;
const EASE = [0.22, 1, 0.36, 1] as const;

export function TaskCheck({ filled, color }: { filled: boolean; color: string }) {
  const reduced = useReducedMotion() ?? false;
  const t = (delay = 0) => (reduced ? { duration: 0 } : { duration: 0.24, ease: EASE, delay });
  return (
    <m.svg viewBox="0 0 24 24" aria-hidden className="h-6 w-6" style={{ color }} initial={false} animate={{ scale: filled && !reduced ? [1, 1.15, 1] : 1 }} transition={{ duration: 0.34 }}>
      <m.circle cx="12" cy="12" r={R} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray={DASH} initial={false} animate={{ opacity: filled ? 0 : 1 }} transition={t()} />
      <m.circle cx="12" cy="12" r="12" fill="currentColor" style={{ transformBox: "view-box", transformOrigin: "12px 12px" }} initial={false} animate={{ scale: filled ? 1 : 0 }} transition={t()} />
      <m.path d="M7.4 12.4 10.6 15.5 16.6 8.9" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" initial={false} animate={{ pathLength: filled ? 1 : 0, opacity: filled ? 1 : 0 }} transition={t(0.06)} />
    </m.svg>
  );
}

export function StrikeText({ struck, children }: { struck: boolean; children: ReactNode }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <span className="min-w-0">
      <m.span
        className="[box-decoration-break:clone]"
        style={{ backgroundImage: "linear-gradient(currentColor, currentColor)", backgroundRepeat: "no-repeat", backgroundPosition: "0 55%" }}
        initial={false}
        animate={{ backgroundSize: `${struck ? 100 : 0}% 1.5px` }}
        transition={reduced ? { duration: 0 } : { duration: 0.35, ease: [0.65, 0, 0.35, 1] }}
      >
        {children}
      </m.span>
    </span>
  );
}
