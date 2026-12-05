/*
 * Rare UI (https://rareui.com) - bounce-sidebar bileşeninden uyarlandı.
 * Copyright (c) 2026 Swami Malode. Lisans: MIT + Commons Clause + Attribution.
 * Değişiklikler: simgeler ve sayaç rozeti, motion/arc yerine anahtar kare sekmesi, uygulama renkleri,
 * hareket azaltma desteği.
 */
"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { m } from "../motion";

export type SidebarItem = { href: string; label: string; icon: ComponentType<{ size?: number; strokeWidth?: number }>; badge?: number };

const useLayout = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Kenar menü: etkin sayfayı gösteren nokta yeni öğeye sekerek gider. `children` işlevi bağlantı çizer. */
export default function BounceSidebar({ active, children }: { active: string; children: (link: (item: SidebarItem) => ReactNode) => ReactNode }) {
  const reduced = useReducedMotion() ?? false;
  const root = useRef<HTMLDivElement>(null);
  const [y, setY] = useState<number | null>(null);

  const measure = useCallback(() => {
    const box = root.current;
    const el = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!box || !el) return setY(null);
    const a = el.getBoundingClientRect();
    setY(a.top - box.getBoundingClientRect().top + a.height / 2 - 3);
  }, []);

  useLayout(() => {
    measure();
  }, [active, measure]);

  useEffect(() => {
    const box = root.current;
    box?.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    document.fonts?.ready.then(measure);
    return () => {
      box?.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  const link = ({ href, label, icon: Icon, badge }: SidebarItem) => {
    const on = href === active;
    return (
      <Link
        key={href}
        href={href}
        aria-current={on ? "page" : undefined}
        className={`flex min-h-9 shrink-0 items-center gap-3 rounded-xl py-1.5 pl-5 pr-3 text-sm font-medium transition-colors duration-200 ${
          on ? "bg-[var(--primary-soft)] text-brand-700 dark:text-brand-200" : "muted hover:bg-black/[0.04] hover:text-[var(--text)] dark:hover:bg-white/[0.05]"
        }`}
      >
        <Icon size={18} strokeWidth={on ? 2.25 : 2} />
        {label}
        {Boolean(badge) && <span className="ml-auto rounded-full bg-brand-600 px-2 text-xs font-bold text-white">{badge}</span>}
      </Link>
    );
  };

  return (
    <div ref={root} data-slot="bounce-sidebar" className="relative flex min-h-0 flex-1 flex-col">
      {y !== null && (
        <m.span
          aria-hidden
          className="pointer-events-none absolute left-2 top-0 z-10 h-1.5 w-1.5 rounded-full bg-[var(--primary)]"
          initial={false}
          animate={reduced ? { y } : { y, x: [0, -7, 0] }}
          transition={reduced ? { duration: 0 } : { y: { type: "spring", stiffness: 420, damping: 30 }, x: { duration: 0.3, ease: "easeOut" } }}
        />
      )}
      {children(link)}
    </div>
  );
}
