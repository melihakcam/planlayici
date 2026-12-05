"use client";

import { AnimatePresence, LazyMotion, MotionConfig, m, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

/** Animasyon özellikleri ayrı pakette: kök yerleşim yalnızca çekirdeği taşır. */
const loadFeatures = () => import("./motion-features").then((mod) => mod.default);

/** Tüm uygulama: motion özellikleri ilk çizimden sonra yüklenir (içerik hiçbir koşulda görünmez kalmaz) + "hareketi azalt" ayarına saygı */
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

/** Sayfa geçişi: yalnızca CSS animasyonu; JS çalışmasa da içerik her zaman görünür */
export function PageTransition({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <div key={id} className="page-enter">
      {children}
    </div>
  );
}

/** Kartların sırayla belirmesi (i: sıra numarası); CSS animasyonu */
export function Rise({ i = 0, className, children }: { i?: number; className?: string; children: React.ReactNode }) {
  return (
    <div className={`rise-in ${className ?? ""}`} style={{ animationDelay: `${Math.min(i, 6) * 50}ms` }}>
      {children}
    </div>
  );
}

/** Liste öğesi: eklenirken belirir (CSS; JS olmadan da görünür), çıkarken küçülür. AnimatePresence içinde kullan. */
export function ListItem({ className, children }: { className?: string; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <m.div
      className={`rise-in ${className ?? ""}`}
      initial={false}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: reduced ? 0 : 0.15 } }}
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
