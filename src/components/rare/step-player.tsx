/*
 * Rare UI (https://rareui.com) - step-player bileşeninden uyarlandı.
 * Copyright (c) 2026 Swami Malode. Lisans: MIT + Commons Clause + Attribution.
 * Değişiklikler: flubber ve otomatik oynatma çıkarıldı (adımları kullanıcı ilerletir), adım adları, uygulama
 * renkleri, Türkçe etiketler, 44 px dokunma alanı.
 */
"use client";

import { useReducedMotion } from "motion/react";
import { m } from "../motion";

/** Adım göstergesi: etkin adım uzun hapa dönüşür; her nokta dokunulabilir. */
export default function StepPlayer({ steps, value, onChange }: { steps: string[]; value: number; onChange: (i: number) => void }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <div data-slot="step-player" className="flex items-center justify-between gap-3">
      <p className="min-w-0 text-sm font-semibold" aria-live="polite">
        <span className="muted mr-2 text-xs font-medium tabular-nums">
          {value + 1}/{steps.length}
        </span>
        {steps[value]}
      </p>
      <div role="group" aria-label="Adımlar" className="surface-2 flex shrink-0 items-center rounded-full px-2">
        {steps.map((label, i) => (
          <button
            key={label}
            type="button"
            aria-label={`${i + 1}. adım: ${label}`}
            aria-current={i === value ? "step" : undefined}
            onClick={() => onChange(i)}
            className="grid h-11 min-w-7 place-items-center rounded-full px-1"
          >
            <m.span
              initial={false}
              animate={{ width: i === value ? 34 : 8 }}
              transition={reduced ? { duration: 0 } : { type: "spring", duration: 0.4, bounce: 0.15 }}
              className={`block h-2 rounded-full ${i <= value ? "bg-[var(--primary)]" : "bg-[color-mix(in_srgb,var(--muted)_45%,transparent)]"}`}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
