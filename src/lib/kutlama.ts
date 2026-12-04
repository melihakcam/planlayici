/** Kutlama: konfeti (tembel yüklenir) + titreşim. Hareket azaltma açıksa yalnızca titreşim. */

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function colors(): string[] {
  const cs = getComputedStyle(document.documentElement);
  const pick = (v: string, d: string) => cs.getPropertyValue(v).trim() || d;
  return [pick("--g2", "#7c3aed"), pick("--g3", "#db2777"), pick("--g4", "#f97316"), pick("--brand-300", "#c4b5fd"), "#ffffff"];
}

/** origin: 0–1 arası ekran konumu */
async function burst(opts: { x: number; y: number; count: number; spread: number; velocity: number; scalar: number }) {
  if (reduced()) return;
  const confetti = (await import("canvas-confetti")).default;
  confetti({
    particleCount: opts.count,
    spread: opts.spread,
    startVelocity: opts.velocity,
    scalar: opts.scalar,
    ticks: 90,
    gravity: 1.1,
    origin: { x: opts.x, y: opts.y },
    colors: colors(),
    disableForReducedMotion: true,
    zIndex: 100,
  });
}

function vibrate(ms: number | number[]) {
  try {
    navigator.vibrate?.(ms);
  } catch {}
}

/** Bir iş bitince: işaret kutusundan küçük bir patlama */
export function taskCelebrate(el?: Element | null) {
  vibrate(10);
  if (typeof window === "undefined") return;
  const r = el?.getBoundingClientRect();
  const x = r ? (r.left + r.width / 2) / window.innerWidth : 0.5;
  const y = r ? (r.top + r.height / 2) / window.innerHeight : 0.6;
  void burst({ x, y, count: 18, spread: 60, velocity: 22, scalar: 0.7 });
}

/** Gün hedefi / en önemli işler tamam: iki yandan büyük kutlama */
export function bigCelebrate() {
  vibrate([20, 40, 20]);
  void burst({ x: 0.2, y: 0.7, count: 70, spread: 75, velocity: 48, scalar: 1 });
  setTimeout(() => void burst({ x: 0.8, y: 0.7, count: 70, spread: 75, velocity: 48, scalar: 1 }), 180);
}

/** Günde bir kez kutlama: aynı gün tekrarlanmaz. true dönerse ilk kez kutlandı. */
export function celebrateOncePerDay(kind: string, date: string): boolean {
  const key = `kutlama:${kind}:${date}`;
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, "1");
  } catch {}
  bigCelebrate();
  return true;
}
