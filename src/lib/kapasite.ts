import { addDays, parseYmd, ymd } from "./db";
import { adjustEstimate, dayCapacity, scoreTask, type CapacityResult } from "./engine";
import { enerjiSiniri } from "./engine/enerji-gun";
import { energyBetween } from "./enerji";
import { gunSiniri } from "./engine/sablon";
import { templateDays } from "./sablonlar";
import { listEvents } from "./events";
import { dayBounds, dayStatesBetween } from "./gun";
import { getInsight, visibleMultiplier } from "./insight";
import { listProjectStats } from "./projects";
import { freeSlots } from "./scheduler";
import { getSettings } from "./settings";
import { listTasks } from "./tasks";

const DEEP_CAP_MIN = 240;
const H = 3_600_000;

export type CapacityItem = { taskId: string; title: string; minutes: number; energy: "derin" | "hafif"; postponed: number; score: number; blocked: boolean };
export type DayCapacity = {
  date: string;
  offset: number;
  capacity: CapacityResult;
  items: CapacityItem[];
  /** Taşma varsa kaldırılması en az zarar verecek (en düşük sıralı) işler */
  candidates: CapacityItem[];
  calibration: { multiplier: number; samples: number } | null;
};

/**
 * Bugün (offset 0) ya da yarın (1) için kapasite: boş süre + o güne konmuş görev blokları, planlanan işlerin
 * (geçmiş sapma çarpanıyla düzeltilmiş) toplamıyla karşılaştırılır. Planlanan = o günün blokları + o güne
 * ayrılmış ama bloğu olmayan işler.
 */
export async function dayCapacityFor(offset: number): Promise<DayCapacity> {
  const now = Date.now();
  const s = await getSettings();
  // Öznel gün: açık bir "güne başla" kaydı varsa (gece yarısından sonra dünün kaydı da olabilir) o günün tarihi.
  const base = await dayBounds(now);
  const baseMid = parseYmd(base.date);
  const mid = (n: number) => addDays(baseMid, n).getTime();
  const date = ymd(addDays(baseMid, offset));
  const states = await dayStatesBetween(mid(0), mid(offset + 2));
  const endOf = (n: number) => {
    const st = n === 0 ? base.state : states.get(ymd(addDays(baseMid, n)));
    return st ? Math.max(mid(n + 1), st.endMs && st.endMs > st.startMs ? st.endMs : st.startMs + s.wakeHours * H) : mid(n + 1);
  };
  // Gün sınırları: gece yarısını aşan uyanıklık penceresi, başladığı günün sayılır.
  const lo = offset === 0 ? mid(0) : Math.max(mid(offset), endOf(offset - 1));
  const hi = endOf(offset);
  const from = offset === 0 ? now : lo;

  const [slots, events, tasks, projects, insight] = await Promise.all([
    freeSlots(from, offset + 2),
    listEvents(lo, hi),
    listTasks(),
    listProjectStats(),
    getInsight(),
  ]);
  const freeMs = slots.filter((x) => x.start >= lo && x.start < hi).reduce((a, x) => a + (x.end - x.start), 0);
  const area = new Map(projects.map((p) => [p.id, p.area]));
  const byTask = new Map(tasks.map((t) => [t.id, t]));

  const blockMin = new Map<string, number>();
  for (const e of events) {
    if (!e.task_id || e.all_day || e.start_ms < lo || e.start_ms >= hi || e.end_ms <= from) continue;
    blockMin.set(e.task_id, (blockMin.get(e.task_id) ?? 0) + Math.round((e.end_ms - Math.max(e.start_ms, from)) / 60_000));
  }
  const ids = new Set(blockMin.keys());
  for (const t of tasks) {
    if (t.status === "todo" && !t.parent_id && (t.planned_date === date || t.top_date === date)) ids.add(t.id);
  }

  const items: CapacityItem[] = [];
  const ctx = { tzOffsetMin: insight.tzOffsetMin, profile: insight.profile };
  for (const id of ids) {
    const t = byTask.get(id);
    if (!t || t.status !== "todo") continue;
    const blocked = blockMin.has(id);
    const minutes = blocked ? blockMin.get(id)! : adjustEstimate(t.duration_min, insight.multiplierFor((t.project_id && area.get(t.project_id)) || "genel"));
    const r = scoreTask({ id: t.id, priority: t.priority, due: t.due, energy: t.energy, postponed: t.postponed }, ctx);
    items.push({ taskId: t.id, title: t.title, minutes, energy: t.energy === "derin" ? "derin" : "hafif", postponed: t.postponed ?? 0, score: r.score, blocked });
  }
  items.sort((a, b) => b.score - a.score);

  const blocksTotal = items.filter((i) => i.blocked).reduce((a, i) => a + i.minutes, 0);
  let freeMin = Math.round(freeMs / 60_000) + blocksTotal;
  const energy = (await energyBetween(mid(offset), mid(offset))).get(date);
  const max = enerjiSiniri(energy, gunSiniri((await templateDays(mid(offset), mid(offset))).get(date), s.dailyMaxMinutes));
  if (max !== null) freeMin = Math.min(freeMin, max / 60_000);
  // Süreler zaten çarpanla düzeltildi; çarpan burada 1 verilir.
  const capacity = dayCapacity(freeMin, items.map((i) => ({ minutes: i.minutes, energy: i.energy })), 1, DEEP_CAP_MIN);
  const candidates = capacity.level === "ok" ? [] : [...items].reverse().slice(0, 3);
  return { date, offset, capacity, items, candidates, calibration: visibleMultiplier(insight) };
}
