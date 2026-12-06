/** Ortak boş zaman: iki kişinin boş aralıklarının kesişimi (saf işlevler). */
import { ceilStep, STEP, type Slot } from "./window.ts";

/** İki aralık listesinin kesişimi (ikisi de sıralı, kendi içinde çakışmasız). */
export function intersectSlots(a: Slot[], b: Slot[], minMs = STEP): Slot[] {
  const out: Slot[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const start = Math.max(a[i].start, b[j].start);
    const end = Math.min(a[i].end, b[j].end);
    if (end - start >= minMs) out.push({ start, end });
    if (a[i].end < b[j].end) i++;
    else j++;
  }
  return out;
}

/** Boşluğun, ortak aralıklardan `len` ms sığan ilk parçası; yoksa null. */
export function ortakParca(win: Slot, ortak: Slot[], len: number): Slot | null {
  for (const o of ortak) {
    const start = ceilStep(Math.max(win.start, o.start));
    const end = Math.min(win.end, o.end);
    if (end - start >= len) return { start, end };
  }
  return null;
}
