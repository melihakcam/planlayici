import { addDays, me, ymd } from "./db";
import { adjustEstimate, scoreTask } from "./engine";
import { getInsight } from "./insight";
import { listProjectStats } from "./projects";
import { listTasks } from "./tasks";
import type { Suggestion } from "./types";

/**
 * Bugün için iş önerileri. Sıralama engine/rank.ts ile yapılır (öncelik, son tarih, enerji uyumu, erteleme,
 * proje hedef açığı); bugüne ayrılma ve proje teslimi ek puan verir. Nedenler kullanıcıya gösterilir.
 * 3 ve üzeri ertelenen işlerde suggestShrink açılır: küçültme / bırakma / yeniden planlama önerilir.
 */
export async function suggestTasks(limit = 15): Promise<Suggestion[]> {
  const [tasks, projects, insight] = await Promise.all([listTasks(), listProjectStats(), getInsight()]);
  const today = ymd(new Date());
  const day = (n: number) => ymd(addDays(new Date(), n));
  const byId = new Map(projects.map((p) => [p.id, p]));

  const parents = new Set(tasks.filter((t) => t.parent_id && t.status === "todo").map((t) => t.parent_id));
  const self = me();
  const candidates = tasks.filter(
    (t) =>
      t.status === "todo" &&
      // Ortak projede başkasına atanmış işler bu kullanıcının önerilerine girmez.
      (t.assignee === self || t.assignee === "ikimiz" || (!t.assignee && t.user_id === self)) &&
      !parents.has(t.id) &&
      // Bugünden sonraki bir güne zaten ayrılmış işler önerilmez.
      !(t.event_start && ymd(new Date(t.event_start)) > today) &&
      (!t.project_id || byId.get(t.project_id)?.status !== "paused"),
  );

  return candidates
    .map((task) => {
      const p = task.project_id ? byId.get(task.project_id) : undefined;
      const gap = p && p.weekly_hours > 0 ? Math.max(0, p.weekly_hours - p.week_done_h - p.week_planned_h) / p.weekly_hours : 0;
      const r = scoreTask(
        { id: task.id, priority: task.priority, due: task.due, energy: task.energy, postponed: task.postponed, projectGap: gap },
        { tzOffsetMin: insight.tzOffsetMin, profile: insight.profile },
      );
      let score = r.score;
      const reasons = [...r.reasons];
      if (task.planned_date && task.planned_date <= today) (score += 20), reasons.push("Bugüne ayrılmış");
      if (p?.deadline && p.deadline <= day(7)) (score += 10), reasons.push(`${p.name} teslimi yakın`);
      if (p && gap > 0 && gap < 0.3) reasons.push(`${p.name}: haftalık hedefin ${(gap * p.weekly_hours).toFixed(1)} sa gerisinde`);
      // Bekleyen işler zamanla öne çıksın
      score += Math.min(8, (Date.now() - Date.parse(task.created_at)) / 864e5);
      const adjMin = adjustEstimate(task.duration_min, insight.multiplierFor(p?.area ?? "genel"));
      return { task, score: Math.round(score), reasons, suggestShrink: r.suggestShrink, adjMin };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
