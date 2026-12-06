/**
 * Haftalık proje hedeflerini günlere dağıtır. Saf işlevler; en az 45 dakikalık oturum varsayar.
 */
import { derinErken, enerjiDerin, enerjiSiniri, type Enerji } from "./enerji-gun.ts";
import { earliestStart } from "./place.ts";
import { clipToHourWindows, dateKey, inHourWindows, MIN, STEP, type HourWindow, type Slot } from "./window.ts";

export const GOAL_SESSION_MIN = 45;

export type GoalProject = {
  id: string;
  weeklyHours: number;
  /** Bu hafta takvimde duran oturum sayısı */
  placedSessions: number;
  area?: string | null;
  energy?: "derin" | "hafif" | null;
};

export type DayGoal = { projectId: string; sessions: number; remainingSessions: number; energy: "derin" | "orta" | "hafif" };

export function areaEnergy(area?: string | null): "derin" | "orta" | "hafif" {
  if (area === "yazilim" || area === "is") return "derin";
  if (area === "okul") return "orta";
  return "hafif";
}

export function goalSessions(weeklyHours: number, sessionMin = GOAL_SESSION_MIN): number {
  return Math.max(0, Math.ceil((Math.max(0, Number(weeklyHours) || 0) * 60) / sessionMin));
}

export function remainingSessions(weeklyHours: number, placedSessions: number, sessionMin = GOAL_SESSION_MIN): number {
  return Math.max(0, goalSessions(weeklyHours, sessionMin) - Math.max(0, Math.round(placedSessions)));
}

/** Kalan oturumları kalan günlere eşit dağıtır; bugün en az bir oturum önerir. */
export function sessionsForDay(remaining: number, daysLeft: number): number {
  if (remaining <= 0 || daysLeft <= 0) return 0;
  return Math.ceil(remaining / Math.max(1, Math.ceil(daysLeft)));
}

/** Bugünün önerisi: derin işler önce, sonra hedefe en uzak proje. */
export function suggestDaySessions(projects: GoalProject[], daysLeft: number, sessionMin = GOAL_SESSION_MIN): DayGoal[] {
  return projects
    .filter((p) => p.weeklyHours > 0)
    .map((p) => {
      const energy = p.energy ?? areaEnergy(p.area);
      const remaining = remainingSessions(p.weeklyHours, p.placedSessions, sessionMin);
      return { projectId: p.id, sessions: sessionsForDay(remaining, daysLeft), remainingSessions: remaining, energy };
    })
    .filter((p) => p.sessions > 0)
    .sort((a, b) => {
      const rank = { derin: 0, orta: 1, hafif: 2 };
      return rank[a.energy] - rank[b.energy] || b.remainingSessions - a.remainingSessions || a.projectId.localeCompare(b.projectId);
    });
}

export type GoalNeed = { id: string; minutes: number; area?: string | null };
export type GoalPlacement = { projectId: string; start: number; end: number };

/**
 * Haftalık hedeflerin kalanını günlere dağıtır: her güne kalan oturum / kalan gün kadar, derin işler verimli
 * saatlere, hafif işler onların dışına. Boş aralıklar gün modelinden gelir; oturum 45 dakikadan kısa olmaz.
 */
export function distributeGoals(i: {
  needs: GoalNeed[];
  slots: Slot[];
  best: HourWindow[];
  /** Takvimde zaten duran çalışma blokları (mola ve günlük sınır için) */
  blocks?: Slot[];
  bufferMs: number;
  longBreakMs: number;
  /** Günlük toplam çalışma sınırı; 0 = sınırsız */
  dailyMaxMs?: number;
  /** Sabah enerji cevapları (tarih → seviye) */
  energy?: Map<string, Enerji>;
}): { placed: GoalPlacement[]; unplaced: { projectId: string; sessions: number }[] } {
  const len = GOAL_SESSION_MIN * MIN;
  const blocks = [...(i.blocks ?? [])];
  const days = [...new Set(i.slots.filter((s) => s.end - s.start >= len).map((s) => dateKey(new Date(s.start))))].sort();
  const load = new Map<string, number>();
  for (const b of blocks) load.set(dateKey(new Date(b.start)), (load.get(dateKey(new Date(b.start))) ?? 0) + (b.end - b.start));
  const rank = { derin: 0, orta: 1, hafif: 2 };
  const needs = i.needs
    .map((n) => ({ id: n.id, energy: areaEnergy(n.area), left: goalSessions(n.minutes / 60) }))
    .filter((n) => n.left > 0)
    .sort((a, b) => rank[a.energy] - rank[b.energy] || b.left - a.left || a.id.localeCompare(b.id));
  const placed: GoalPlacement[] = [];

  const find = (day: string, energy: "derin" | "orta" | "hafif"): number | null => {
    const level = i.energy?.get(day);
    const max = enerjiSiniri(level, i.dailyMaxMs || null);
    if (max !== null && (load.get(day) ?? 0) + len > max) return null;
    const best = enerjiDerin(level, i.best);
    const own = i.slots
      .filter((s) => dateKey(new Date(s.start)) === day)
      // Yorgun günde derin iş öğleden önceye konmaz
      .map((s) => (energy === "derin" && derinErken(level, s.start) ? { start: new Date(s.start).setHours(12, 0, 0, 0), end: s.end } : s));
    for (const strict of [true, false]) {
      for (const s of own) {
        const win = strict && energy === "derin" ? clipToHourWindows(s, best, len) : s;
        if (!win) continue;
        // 15 dakikalık adımlarla ilk uygun başlangıç
        for (let from = win.start; from + len <= win.end; from += STEP) {
          const at = earliestStart({ start: from, end: win.end }, len, blocks, i.bufferMs, i.longBreakMs);
          if (at == null) break;
          if (strict && energy === "hafif" && inHourWindows(at, best)) {
            from = at;
            continue;
          }
          return at;
        }
      }
    }
    return null;
  };
  const put = (n: (typeof needs)[number], day: string, max: number) => {
    for (let k = 0; k < max && n.left > 0; k++) {
      const at = find(day, n.energy);
      if (at == null) return;
      placed.push({ projectId: n.id, start: at, end: at + len });
      blocks.push({ start: at, end: at + len });
      load.set(day, (load.get(day) ?? 0) + len);
      n.left--;
    }
  };

  // Önce eşit pay, sonra yer kalan günlere artanlar.
  days.forEach((day, d) => needs.forEach((n) => put(n, day, sessionsForDay(n.left, days.length - d))));
  days.forEach((day) => needs.forEach((n) => put(n, day, n.left)));
  placed.sort((a, b) => a.start - b.start);
  return { placed, unplaced: needs.filter((n) => n.left > 0).map((n) => ({ projectId: n.id, sessions: n.left })) };
}
