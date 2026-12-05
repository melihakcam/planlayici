/*
 * Rare UI (https://rareui.com) - toast bileşeninden uyarlandı.
 * Copyright (c) 2026 Swami Malode. Lisans: MIT + Commons Clause + Attribution.
 * Değişiklikler: sonner ve figma-squircle bağımlılıkları çıkarıldı (kendi küçük yığın yöneticisi), eylem düğmesi
 * ("Geri al"), uygulamanın tema renkleri, Türkçe etiketler, hareket azaltma desteği.
 */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, m } from "../motion";
import { useReducedMotion } from "motion/react";
import type { ToastAction, ToastKind } from "../toast";

type Item = { id: number; message: string; kind: ToastKind; action?: ToastAction; duration: number };
export type ToastDetail = { message: string; kind?: ToastKind; action?: ToastAction; duration?: number };

const TONES: Record<ToastKind, string> = {
  success: "bg-[#34C759] dark:bg-[#30D158]",
  error: "bg-[#FF3B30] dark:bg-[#FF453A]",
  info: "bg-[#007AFF] dark:bg-[#0A84FF]",
};
const MAX = 3;

function Glyph({ kind, reduced }: { kind: ToastKind; reduced: boolean }) {
  const stroke = {
    initial: reduced ? false : { pathLength: 0 },
    animate: { pathLength: 1 },
    transition: reduced ? { duration: 0 } : { duration: 0.3, delay: 0.12, ease: "easeOut" as const },
  } as const;
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {kind === "success" && <m.path d="M6 12.5l4 4 8-9" {...stroke} />}
      {kind === "error" && (
        <>
          <m.path d="M7.5 7.5l9 9" {...stroke} />
          <m.path d="M16.5 7.5l-9 9" {...stroke} />
        </>
      )}
      {kind === "info" && (
        <>
          <circle cx="12" cy="6.25" r="1.6" fill="currentColor" stroke="none" />
          <m.path d="M12 11v7" {...stroke} />
        </>
      )}
    </svg>
  );
}

function Card({ item, onClose }: { item: Item; onClose: () => void }) {
  const reduced = useReducedMotion() ?? false;
  const [paused, setPaused] = useState(false);
  const left = useRef(item.duration);
  const startedAt = useRef(0);

  useEffect(() => {
    if (paused) return;
    startedAt.current = Date.now();
    const t = setTimeout(onClose, left.current);
    return () => {
      clearTimeout(t);
      left.current = Math.max(800, left.current - (Date.now() - startedAt.current));
    };
  }, [paused, onClose]);

  return (
    <m.div
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, transition: { duration: 0.16 } }}
      transition={reduced ? { duration: 0.1 } : { type: "spring", stiffness: 520, damping: 34 }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      data-slot="toast"
      data-type={item.kind}
      className="pointer-events-auto flex w-full items-center gap-3 rounded-[22px] border border-theme p-2.5 shadow-[0_2px_5px_rgba(0,0,0,0.08),0_12px_32px_rgba(0,0,0,0.14)]"
      style={{ background: "var(--panel)", color: "var(--text)" }}
    >
      <m.span
        aria-hidden
        initial={reduced ? false : { scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 320, damping: 22, delay: 0.1 }}
        className={`grid size-9 shrink-0 place-items-center rounded-[12px] text-white ${TONES[item.kind]}`}
      >
        <Glyph kind={item.kind} reduced={reduced} />
      </m.span>
      <p className="min-w-0 flex-1 py-1 text-sm font-semibold leading-5 tracking-[-0.01em]">{item.message}</p>
      {item.action && (
        <button
          type="button"
          data-slot="toast-action"
          onClick={async () => {
            onClose();
            await item.action!.onClick();
          }}
          className="surface-2 h-11 shrink-0 rounded-[12px] px-4 text-[13px] font-semibold transition active:scale-95 hover:brightness-95 dark:hover:brightness-125"
        >
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="Kapat"
        onClick={onClose}
        className="muted -mr-0.5 grid size-8 shrink-0 place-items-center rounded-full hover:bg-black/5 dark:hover:bg-white/10"
      >
        <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden>
          <path d="M7 7l10 10M17 7L7 17" />
        </svg>
      </button>
    </m.div>
  );
}

/** Uygulamanın tek bildirim yığını: `toast()` olaylarını dinler, en fazla 3 bildirim gösterir. */
export function Toaster({ drain, raised }: { drain: () => ToastDetail[]; raised?: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const seq = useRef(0);

  useEffect(() => {
    const add = (d: ToastDetail) => {
      const id = ++seq.current;
      const duration = d.duration ?? (d.action ? 7000 : 4000);
      setItems((l) => [...l.slice(-(MAX - 1)), { id, message: d.message, kind: d.kind ?? "info", action: d.action, duration }]);
    };
    const h = (e: Event) => add((e as CustomEvent).detail as ToastDetail);
    // Bileşen yüklenmeden önce gelen bildirimler
    drain().forEach(add);
    window.addEventListener("planlayici:toast", h);
    return () => window.removeEventListener("planlayici:toast", h);
  }, [drain]);

  const close = useCallback((id: number) => setItems((l) => l.filter((x) => x.id !== id)), []);

  return (
    <div
      className={`pointer-events-none fixed inset-x-3 z-[60] mx-auto flex max-w-md flex-col gap-2 md:inset-x-auto md:left-auto md:right-6 md:mx-0 md:w-[26rem] ${
        // Bekleyen yakalama rozeti görünürken bir basamak yukarıda durur
        raised ? "bottom-[calc(11rem+env(safe-area-inset-bottom))] md:bottom-32" : "bottom-[calc(9rem+env(safe-area-inset-bottom))] md:bottom-24"
      }`}
      aria-live="polite"
      role="status"
    >
      <AnimatePresence initial={false}>
        {items.map((it) => (
          <Card key={it.id} item={it} onClose={() => close(it.id)} />
        ))}
      </AnimatePresence>
    </div>
  );
}

export default Toaster;
