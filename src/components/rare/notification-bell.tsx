/*
 * Rare UI (https://rareui.com) - notification-bell bileşeninden uyarlandı.
 * Copyright (c) 2026 Swami Malode. Lisans: MIT + Commons Clause + Attribution.
 * Değişiklikler: radix-slot çıkarıldı, sayaç tekeri yerine sade rozet, uygulama renkleri, Türkçe etiket.
 */
"use client";

import { useEffect, useRef } from "react";
import { animate, useMotionValue, useReducedMotion, useSpring, useTransform, useVelocity } from "motion/react";
import { AnimatePresence, m } from "../motion";

/** Bildirim zili: sayı artınca ya da dokununca sallanır; tokmak geriden gelir. */
export default function NotificationBell({ count = 0, label, onClick }: { count?: number; label: string; onClick?: () => void }) {
  const reduced = useReducedMotion() ?? false;
  const swing = useMotionValue(0);
  const clapper = useSpring(useTransform(useVelocity(swing), [-450, 0, 450], [13, 0, -13], { clamp: true }), { stiffness: 300, damping: 14 });
  const previous = useRef(count);

  const ring = () => {
    if (!reduced) animate(swing, 0, { type: "spring", stiffness: 220, damping: 10, velocity: 520 });
  };
  useEffect(() => {
    if (count > previous.current) ring();
    previous.current = count;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  return (
    <button
      type="button"
      data-slot="notification-bell"
      aria-label={label}
      title={label}
      onClick={() => {
        ring();
        onClick?.();
      }}
      className="surface-2 relative grid h-11 w-11 shrink-0 place-items-center rounded-full text-brand-600 transition-transform active:scale-90 dark:text-brand-300"
    >
      <m.svg viewBox="0 0 18 18" width="22" height="22" fill="currentColor" aria-hidden style={{ rotate: swing, transformOrigin: "50% 12%" }}>
        <path
          fillOpacity={0.6}
          d="M3.5 6.5C3.5 3.46 5.96 1 9 1s5.5 2.46 5.5 5.5v4.25c0 .69.56 1.25 1.25 1.25a.75.75 0 0 1 0 1.5H2.25a.75.75 0 0 1 0-1.5c.69 0 1.25-.56 1.25-1.25V6.5Z"
        />
        <m.path
          style={{ rotate: clapper, transformBox: "fill-box", transformOrigin: "50% 0%" }}
          d="M10.2 15H7.8a.5.5 0 0 0-.49.6c.17.82.87 1.4 1.69 1.4s1.52-.58 1.69-1.4a.5.5 0 0 0-.49-.6Z"
        />
      </m.svg>
      <AnimatePresence initial={false}>
        {count > 0 && (
          <m.span
            aria-hidden
            className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#dc2626] px-1 text-[11px] font-bold tabular-nums text-white"
            initial={reduced ? false : { scale: 0 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0 }}
          >
            {count > 9 ? "9+" : count}
          </m.span>
        )}
      </AnimatePresence>
    </button>
  );
}
