"use client";

import { AnimatePresence, LazyMotion, MotionConfig, m } from "motion/react";
import { useEffect, useRef, useState } from "react";

// Hareket özellikleri sayfa açılışını bloklamasın diye ayrı parçadan, tembel yüklenir.
const loadFeatures = () => import("./motion-features").then((r) => r.default);

/** Tüm uygulama: tembel yüklenen motion + "hareketi azalt" ayarına saygı */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={loadFeatures} strict>
        {children}
      </LazyMotion>
    </MotionConfig>
  );
}

export { AnimatePresence, m };

const EASE = [0.2, 0.7, 0.2, 1] as const;

/** Sayfa geçişi: kısa solma + hafif yükselme */
export function PageTransition({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <m.div key={id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, ease: EASE }}>
      {children}
    </m.div>
  );
}

/** Kartların sırayla belirmesi (i: sıra numarası) */
export function Rise({ i = 0, className, children }: { i?: number; className?: string; children: React.ReactNode }) {
  return (
    <m.div
      className={className}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: EASE, delay: Math.min(i, 6) * 0.05 }}
    >
      {children}
    </m.div>
  );
}

/** Liste öğesi: eklenirken belirir, çıkarken küçülür, yer değişince kayar. AnimatePresence içinde kullan. */
export function ListItem({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <m.div
      layout="position"
      className={className}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.15 } }}
      transition={{ duration: 0.2, ease: EASE }}
    >
      {children}
    </m.div>
  );
}

const prefersReduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Sayı saymaya başlar: ilk görünüşte 0'dan değere kayar, sonraki değişimlerde eski değerden yenisine. */
export function CountUp({ value, format = (n: number) => String(Math.round(n)), ms = 700 }: { value: number; format?: (n: number) => string; ms?: number }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (prefersReduced() || !Number.isFinite(value)) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      from.current = a + (value - a) * e;
      setShown(from.current);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <>{format(shown)}</>;
}
