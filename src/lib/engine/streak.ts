/** Seri hesabı: yalnızca tarih listesi (YYYY-MM-DD) ve bugünün tarihi ile çalışan saf fonksiyonlar. */

export type Streak = {
  /** Şu an süren seri (bugün henüz yapılmadıysa dünden gelen seri sürer) */
  current: number;
  /** Bugüne kadarki en uzun seri */
  best: number;
  /** Bugün bu iş zaten yapıldı mı */
  doneToday: boolean;
  /** Seri koptuysa (daha önce seri vardı, dün ve bugün yok) true */
  broken: boolean;
};

const DAY = 86_400_000;
const dayNo = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY);

export function computeStreak(dates: Iterable<string>, today: string): Streak {
  const set = new Set<number>();
  for (const d of dates) if (/^\d{4}-\d{2}-\d{2}$/.test(d)) set.add(dayNo(d));
  const t = dayNo(today);
  const doneToday = set.has(t);

  let current = 0;
  for (let n = doneToday ? t : t - 1; set.has(n); n--) current++;

  const sorted = [...set].filter((n) => n <= t).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = NaN;
  for (const n of sorted) {
    run = n === prev + 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = n;
  }
  return { current, best, doneToday, broken: current === 0 && best > 0 };
}

/** Rozet metni; seri 0 ise suçlamayan, yeniden başlatan bir cümle. */
export function streakLine(kind: "plan" | "close", s: Streak): string {
  if (s.current > 0) return kind === "plan" ? `üst üste ${s.current} gün planladın` : `${s.current} gün gün sonu kapanışı`;
  if (s.broken) return kind === "plan" ? "Yeni bir seri için bugün planlamak yeterli." : "Bugünü kapatarak yeni bir seri başlatabilirsin.";
  return kind === "plan" ? "Bugün planla, seri başlasın." : "Günü kapatınca seri başlar.";
}
