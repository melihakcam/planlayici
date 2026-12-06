export type RankTask = {
  id?: string | number;
  title?: string;
  /** 1 (en yüksek) – 4; boşsa orta kabul edilir */
  priority?: number | null;
  /** YYYY-MM-DD */
  due?: string | null;
  energy?: "derin" | "hafif" | null;
  /** Kaç kez ertelendi */
  postponed?: number;
  /** Projenin haftalık hedefinden eksik kalan oran (0 = hedefte, 1 = hiç yapılmadı) */
  projectGap?: number;
  /** Günün en önemli 3 işi */
  top?: boolean;
  /** Bugüne ayrılmış iş */
  plannedToday?: boolean;
};

export type RankContext = {
  now?: Date;
  /** UTC'ye göre dakika farkı (Türkiye için 180) */
  tzOffsetMin?: number;
  /** 24 saatlik verim profili (energyProfile çıktısı); yoksa nötr (0.5) */
  profile?: number[];
};

export type Ranked<T extends RankTask = RankTask> = {
  task: T;
  score: number;
  reasons: string[];
  /** 3 ve üzeri erteleme: görevi küçültmeyi öner */
  suggestShrink: boolean;
};

const PRIORITY_SCORE: Record<number, number> = { 1: 40, 2: 28, 3: 16, 4: 6 };

function localParts(now: Date, offsetMin: number) {
  const d = new Date(now.getTime() + offsetMin * 60_000);
  return { hour: d.getUTCHours(), dayMs: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) };
}

function dueDays(due: string, todayMs: number): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(due);
  if (!m) return null;
  return Math.round((Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - todayMs) / 86_400_000);
}

export function scoreTask<T extends RankTask>(task: T, ctx: RankContext = {}): Ranked<T> {
  const { now = new Date(), tzOffsetMin = 0, profile } = ctx;
  const { hour, dayMs } = localParts(now, tzOffsetMin);
  const reasons: string[] = [];
  let score = 0;

  // günün en önemli işleri ve bugüne ayrılanlar
  if (task.top) {
    score += 30;
    reasons.push("Günün en önemli 3 işinden");
  }
  if (task.plannedToday) {
    score += 18;
    reasons.push("Bugüne ayrılmış");
  }

  // öncelik
  const p = task.priority ?? null;
  score += p && PRIORITY_SCORE[p] !== undefined ? PRIORITY_SCORE[p] : 14;
  if (p === 1) reasons.push("Öncelik 1");
  else if (p === 2) reasons.push("Öncelik 2");

  // son tarih
  if (task.due) {
    const d = dueDays(task.due, dayMs);
    if (d !== null) {
      if (d < 0) {
        // gecikmiş iş her zaman en üstte
        score += 200 + Math.min(10, -d * 2);
        reasons.push(`Son tarihi ${-d} gün önce geçti`);
      } else if (d === 0) {
        score += 38;
        reasons.push("Bugün son gün");
      } else if (d === 1) {
        score += 28;
        reasons.push("Yarın bitmeli");
      } else if (d <= 3) {
        score += 20;
        reasons.push(`Son tarihe ${d} gün var`);
      } else if (d <= 7) {
        score += 10;
        reasons.push("Bu hafta içinde bitmeli");
      } else score += 3;
    }
  }

  // enerji uyumu
  const s = profile && profile.length === 24 ? profile[hour] : 0.5;
  if (task.energy === "derin") {
    score += (s - 0.5) * 24;
    if (s >= 0.7) reasons.push("Şu an verimli saatlerdesin, derin iş için uygun");
    else if (s < 0.35) reasons.push("Şu an enerjin düşük, derin işi sonraya bırakmak daha iyi");
  } else if (task.energy === "hafif") {
    score += (0.5 - s) * 12;
    if (s < 0.4) reasons.push("Enerjin düşükken hafif iş uygun");
  }

  // erteleme
  const postponed = Math.max(0, task.postponed ?? 0);
  const suggestShrink = postponed >= 3;
  if (postponed > 0) {
    score += Math.min(postponed, 3) * 2;
    reasons.push(suggestShrink ? `${postponed} kez ertelendi, küçültmeyi düşün` : `${postponed} kez ertelendi`);
  }

  // proje haftalık hedef açığı
  const gap = Math.min(1, Math.max(0, task.projectGap ?? 0));
  if (gap > 0) {
    score += gap * 15;
    if (gap >= 0.3) reasons.push("Projenin haftalık hedefinin gerisinde");
  }

  return { task, score: Math.round(score * 10) / 10, reasons, suggestShrink };
}

/** Görevleri "şimdi / bugün ne yapmalıyım" sırasına dizer (yüksek skor önce, eşitlikte girdi sırası korunur). */
export function rankTasks<T extends RankTask>(tasks: T[], ctx: RankContext = {}): Ranked<T>[] {
  return tasks
    .map((t, i) => ({ r: scoreTask(t, ctx), i }))
    .sort((a, b) => b.r.score - a.r.score || a.i - b.i)
    .map((x) => x.r);
}
