export type PlannedTask = { minutes: number; energy: "derin" | "hafif" };

export type CapacityResult = {
  freeMin: number;
  plannedMin: number;
  /** Çarpanla düzeltilmiş toplam süre */
  adjustedMin: number;
  /** Çarpanla düzeltilmiş derin iş süresi */
  deepMin: number;
  /** Boş süreyi ya da derin iş sınırını aşan en büyük miktar (dk) */
  overBy: number;
  level: "ok" | "dolu" | "asiri";
  messages: string[];
};

/** 90 → "1 sa 30 dk", 240 → "4 sa", 45 → "45 dk" */
export function formatMinutes(min: number): string {
  const m = Math.max(0, Math.round(min / 5) * 5);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} dk`;
  return r === 0 ? `${h} sa` : `${h} sa ${r} dk`;
}

export function dayCapacity(freeMin: number, tasks: PlannedTask[], multiplier = 1, deepCapMin = 240): CapacityResult {
  const free = Math.max(0, freeMin);
  const mult = multiplier > 0 ? multiplier : 1;
  let planned = 0;
  let deep = 0;
  for (const t of tasks) {
    if (!(t.minutes > 0)) continue;
    planned += t.minutes;
    if (t.energy === "derin") deep += t.minutes;
  }
  const adjustedMin = Math.round(planned * mult);
  const deepMin = Math.round(deep * mult);

  const freeOver = Math.max(0, adjustedMin - free);
  const deepOver = Math.max(0, deepMin - deepCapMin);
  const overBy = Math.max(freeOver, deepOver);

  const messages: string[] = [];
  let level: CapacityResult["level"] = "ok";

  if (freeOver > 0) {
    level = "asiri";
    messages.push(
      free === 0
        ? `Bugün boş zaman yok, ${formatMinutes(adjustedMin)} iş planlı.`
        : `Planın boş sürenden ${formatMinutes(freeOver)} fazla (${formatMinutes(free)} boş, ${formatMinutes(adjustedMin)} plan).`,
    );
  } else if (adjustedMin >= free * 0.85 && adjustedMin > 0) {
    level = "dolu";
    messages.push(`Gün neredeyse dolu: ${formatMinutes(free)} boşun ${formatMinutes(adjustedMin)} kadarı planlı.`);
  }

  if (deepOver > 0) {
    if (deepMin > deepCapMin * 1.25) level = "asiri";
    else if (level === "ok") level = "dolu";
    messages.push(`Bugün en fazla ~${formatMinutes(deepCapMin)} derin iş sığar, ${formatMinutes(deepMin)} planladın.`);
  }

  if (level !== "ok" && Math.abs(mult - 1) >= 0.1) {
    messages.push(`Süreler geçmişine göre ×${mult.toFixed(1)} ile hesaplandı.`);
  }

  return { freeMin: free, plannedMin: planned, adjustedMin, deepMin, overBy, level, messages };
}
