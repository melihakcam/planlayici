import { addDays, all, parseYmd, ymd } from "./db";
import { energyBetween } from "./enerji";
import { uykuIliskisi } from "./engine/enerji-gun";
import { analysisRecords } from "./analiz";
import { completionRate, estimateDeviation } from "./engine";
import { applyTwinOverrides, buildTwin, twinItems, twinLines, type TwinEstimate } from "./engine/twin";
import { dayStatesBetween } from "./gun";
import { getInsight } from "./insight";
import { getSettings } from "./settings";
import { AREAS } from "./types";

const AREA_LABELS: Record<string, string> = Object.fromEntries(Object.entries(AREAS).map(([k, v]) => [k, v.label]));

/** Son 90 günün kayıtlarından dijital ikizi ve düzenlenebilir maddeleri üretir. */
export async function getTwin() {
  const now = Date.now();
  const from = now - 90 * 86_400_000;
  const [states, recs, insight, postponedRows, focus, s] = await Promise.all([
    dayStatesBetween(from, now + 86_400_000),
    analysisRecords(from),
    getInsight(),
    all<{ area: string | null; title: string; postponed: number }>(
      `SELECT p.area, t.title, COALESCE(tu.postponed, t.postponed)::int AS postponed
       FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
       LEFT JOIN task_user tu ON tu.task_id = t.id AND tu.user_id = @me
       WHERE t.user_id = @me AND t.status = 'todo' AND COALESCE(tu.postponed, t.postponed) > 0
       ORDER BY postponed DESC LIMIT 60`,
    ),
    all<{ started_at: string; minutes: number }>(
      "SELECT started_at, minutes FROM focus_sessions WHERE user_id = @me AND abandoned = 0 AND started_at >= ?",
      [new Date(now - 28 * 86_400_000).toISOString()],
    ),
    getSettings(),
  ]);

  const sleep = [...states].map(([date, d]) => ({ date, startMs: d.startMs, endMs: d.endMs }));
  const labels = (kind: "area" | "project") => (d: ReturnType<typeof estimateDeviation>[number]): TwinEstimate => ({
    key: d.key,
    label: kind === "area" ? AREA_LABELS[d.key] ?? "Genel" : d.label,
    kind,
    ratio: Math.round(d.ratio * 100) / 100,
    n: d.n,
  });
  const area = estimateDeviation(recs, "area").map(labels("area"));
  const project = estimateDeviation(recs, "project").filter((d) => d.key !== "genel").map(labels("project"));
  const counts = { done: 0, partial: 0, skipped: 0 };
  for (const r of recs) if (!r.focusOnly && r.outcome in counts) counts[r.outcome as keyof typeof counts]++;

  const byArea = new Map<string, number>();
  for (const p of postponedRows) {
    const label = p.area ? AREA_LABELS[p.area] ?? "Genel" : "Projesiz";
    byArea.set(label, (byArea.get(label) ?? 0) + p.postponed);
  }
  const focusDays = new Set(focus.map((f) => new Date(f.started_at).toDateString())).size;
  const raw = buildTwin({
    sleep,
    // Az veriyle "verimli saat" demek yanıltıcı olur
    best: recs.length >= 10 || s.twin.bestStart !== undefined ? insight.best : [],
    estimates: [...area, ...project],
    completion: { ...counts, rate: completionRate(counts) },
    postponed: [...byArea].map(([label, count]) => ({ label, count })),
    focusTotalMin: focus.reduce((a, f) => a + f.minutes, 0),
    focusDays,
  });
  const profile = applyTwinOverrides(raw, s.twin);
  // Enerji cevabı ile o günün uyku süresi: önceki günün bitişinden bu günün başlangıcına
  const energy = await energyBetween(from, now);
  const answers = [...energy].flatMap(([date, enerji]) => {
    const today = states.get(date);
    const prev = states.get(ymd(addDays(parseYmd(date), -1)));
    if (!today || !prev?.endMs) return [];
    const uykuSaat = (today.startMs - prev.endMs) / 3_600_000;
    return uykuSaat >= 2 && uykuSaat <= 14 ? [{ enerji, uykuSaat }] : [];
  });
  const sleepLine = uykuIliskisi(answers);
  const kayitGunu = new Set(recs.map((r) => new Date(r.start).toDateString())).size;
  const lines = twinLines(profile, { uyku: sleep.length, kayit: kayitGunu, odak: focusDays });
  return { profile, items: twinItems(profile, s.twin), lines: sleepLine ? [...lines, `${sleepLine} (${answers.length} güne göre)`] : lines };
}

/** Süre sapmaları (son 90 gün): alan ve proje başına, elle düzeltmeler dahil. */
export async function twinEstimates() {
  return (await getTwin()).profile.estimates;
}
