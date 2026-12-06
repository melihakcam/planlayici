/**
 * Dijital ikiz: geçmiş kayıtlardan öğrenilen profil ve kullanıcı düzeltmeleri.
 * Saf işlevler; veritabanına dokunmaz.
 */
import { median } from "./daymodel.ts";

export type TwinOverrides = Record<string, string | number>;

export type TwinSleepSample = { date: string; startMs: number; endMs: number | null };
export type TwinEstimate = { key: string; label: string; kind: "area" | "project"; ratio: number; n: number };
export type TwinProfile = {
  /** 0 = Pazar; uyanma/yatış "HH:MM", veri yoksa null */
  sleep: { weekday: number; wake: string | null; bed: string | null; samples: number }[];
  best: { startHour: number; endHour: number } | null;
  estimates: TwinEstimate[];
  completion: { rate: number | null; done: number; partial: number; skipped: number };
  postponed: { label: string; count: number }[];
  avgFocusMin: number;
};

export type TwinInput = {
  sleep: TwinSleepSample[];
  best: { startHour: number; hours: number }[];
  estimates: TwinEstimate[];
  completion: { done: number; partial: number; skipped: number; rate: number | null };
  postponed: { label: string; count: number }[];
  focusTotalMin: number;
  focusDays: number;
};

export type TwinItem = {
  key: string;
  group: "Uyku" | "Verim" | "Süre" | "Erteleme";
  label: string;
  value: string;
  kind: "time" | "number" | "text";
  suffix?: string;
  step?: number;
  /** Kullanıcı elle değiştirdi */
  manual?: boolean;
};

const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
const parseHm = (s: string | null | undefined): number | null => {
  const m = /^([01]\d|2[0-3]):[0-5]\d$/.exec(s ?? "");
  if (!m) return null;
  const [h, min] = s!.split(":").map(Number);
  return h * 60 + min;
};
const parseDate = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const minuteOfDay = (ms: number) => {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
};
const num = (v: unknown): number | null => (Number.isFinite(Number(v)) ? Number(v) : null);

/** Geçmiş kayıtlardan haftanın günü bazlı uyku, verim, süre ve odak profilini çıkarır. */
export function buildTwin(i: TwinInput): TwinProfile {
  const sleep = Array.from({ length: 7 }, (_, weekday) => {
    const same = i.sleep.filter((s) => parseDate(s.date).getDay() === weekday);
    const wake = median(same.map((s) => minuteOfDay(s.startMs)));
    const bed = median(same.filter((s) => s.endMs != null).map((s) => Math.round((Number(s.endMs) - parseDate(s.date).getTime()) / 60_000)));
    return { weekday, wake: wake == null ? null : hhmm(wake), bed: bed == null ? null : hhmm(bed), samples: same.length };
  });
  const first = i.best[0];
  const best = first ? { startHour: first.startHour, endHour: (first.startHour + Math.max(1, first.hours)) % 24 } : null;
  return {
    sleep,
    best,
    estimates: [...i.estimates].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, "tr")),
    completion: i.completion,
    postponed: [...i.postponed].sort((a, b) => b.count - a.count).slice(0, 4),
    avgFocusMin: i.focusDays > 0 ? Math.round(i.focusTotalMin / i.focusDays) : 0,
  };
}

/** Kullanıcı düzeltmelerini profilin önüne geçirir. Geçersiz değerler yok sayılır. */
export function applyTwinOverrides(profile: TwinProfile, overrides: TwinOverrides): TwinProfile {
  const out: TwinProfile = {
    ...profile,
    sleep: profile.sleep.map((s) => {
      const wake = overrides[`wake:${s.weekday}`];
      const bed = overrides[`bed:${s.weekday}`];
      return {
        ...s,
        wake: typeof wake === "string" && parseHm(wake) != null ? wake : s.wake,
        bed: typeof bed === "string" && parseHm(bed) != null ? bed : s.bed,
      };
    }),
    estimates: profile.estimates.map((e) => {
      const r = num(overrides[`ratio:${e.kind}:${e.key}`]);
      return r != null && r >= 0.5 && r <= 3 ? { ...e, ratio: Math.round(r * 100) / 100 } : e;
    }),
  };
  const bs = num(overrides.bestStart);
  const be = num(overrides.bestEnd);
  if (bs != null && be != null && bs >= 0 && bs <= 23 && be >= 0 && be <= 23 && bs !== be) {
    out.best = { startHour: Math.round(bs), endHour: Math.round(be) };
  }
  const completion = num(overrides.completion);
  if (completion != null && completion >= 0 && completion <= 100) {
    out.completion = { ...out.completion, rate: Math.round(completion) / 100 };
  }
  const focus = num(overrides.focus);
  if (focus != null && focus >= 0 && focus <= 1440) out.avgFocusMin = Math.round(focus);
  return out;
}

/** Verimli saat penceresini planner'ın beklediği biçimde döndürür; düzeltme yoksa null. */
export function twinBest(overrides: TwinOverrides): { startHour: number; hours: number }[] {
  const bs = num(overrides.bestStart);
  const be = num(overrides.bestEnd);
  if (bs == null || be == null || bs < 0 || bs > 23 || be < 0 || be > 23 || bs === be) return [];
  const hours = be > bs ? be - bs : 24 - bs + be;
  return [{ startHour: Math.round(bs), hours: Math.max(1, Math.round(hours)) }];
}

const WEEKDAY_NAMES = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const groupLabel = (e: TwinEstimate) => (e.kind === "area" ? e.label : `Proje: ${e.label}`);
const pct = (rate: number | null) => (rate == null ? "Veri yok" : `%${Math.round(rate * 100)}`);

/** İstatistik kartındaki düzenlenebilir maddeler. */
export function twinItems(profile: TwinProfile, overrides: TwinOverrides): TwinItem[] {
  const items: TwinItem[] = [];
  for (const s of profile.sleep) {
    items.push({ key: `wake:${s.weekday}`, group: "Uyku", label: `${WEEKDAY_NAMES[s.weekday]} uyanma`, value: s.wake ?? "", kind: "time" });
    items.push({ key: `bed:${s.weekday}`, group: "Uyku", label: `${WEEKDAY_NAMES[s.weekday]} yatış`, value: s.bed ?? "", kind: "time" });
  }
  {
    items.push({ key: "bestStart", group: "Verim", label: "Verimli saat başlangıcı", value: profile.best ? String(profile.best.startHour) : "", kind: "number", suffix: ":00" });
    items.push({ key: "bestEnd", group: "Verim", label: "Verimli saat bitişi", value: profile.best ? String(profile.best.endHour) : "", kind: "number", suffix: ":00" });
  }
  for (const e of profile.estimates.slice(0, 10)) {
    items.push({
      key: `ratio:${e.kind}:${e.key}`,
      group: "Süre",
      label: `${groupLabel(e)} gerçek/tahmin`,
      value: String(Math.round(e.ratio * 100) / 100),
      kind: "number",
      step: 0.05,
      suffix: `× · ${e.n} kayıt`,
    });
  }
  items.push({
    key: "completion",
    group: "Süre",
    label: "Tamamlama oranı",
    value: profile.completion.rate == null ? "" : String(Math.round(profile.completion.rate * 100)),
    kind: "number",
    suffix: "%",
  });
  items.push({ key: "focus", group: "Süre", label: "Ortalama günlük odak", value: String(profile.avgFocusMin), kind: "number", suffix: "dk" });
  items.push({
    key: "postponed",
    group: "Erteleme",
    label: "En çok ertelenen işler",
    value:
      typeof overrides.postponed === "string"
        ? overrides.postponed
        : profile.postponed.length
          ? profile.postponed.map((p) => `${p.label} (${p.count})`).join(", ")
          : "Henüz tekrar eden erteleme yok",
    kind: "text",
  });
  return items.map((i) => ({ ...i, manual: i.key in overrides }));
}

/** Her bilginin dayandığı gün sayısı */
export type TwinGunler = { uyku: number; kayit: number; odak: number };
/** Bundan az güne dayanan bilgi gösterilmez */
export const TWIN_EN_AZ_GUN = 5;

/** Kardaki sade Türkçe özet. Gün sayıları verilirse her satır "N güne göre" ile biter, yetersiz veriye dayananlar elenir. */
export function twinLines(profile: TwinProfile, gunler?: TwinGunler): string[] {
  const lines: string[] = [];
  const yeter = (n: number) => !gunler || n >= TWIN_EN_AZ_GUN;
  const ek = (n: number) => (gunler ? ` (${n} güne göre)` : "");
  // Haftanın ortadaki saati; gece yarısından sonraki yatışlar günün sonuna sayılır.
  const typicalMin = (values: (string | null)[]) => {
    const mins = values.map(parseHm).filter((m): m is number => m != null).map((m) => (m < 300 ? m + 1440 : m));
    return median(mins);
  };
  const wakeMin = typicalMin(profile.sleep.map((s) => s.wake));
  const bedMin = typicalMin(profile.sleep.map((s) => s.bed));
  if (yeter(gunler?.uyku ?? 0)) {
    if (wakeMin != null) lines.push(`Genelde ${hhmm(wakeMin)} civarında uyanıyorsun.${ek(gunler?.uyku ?? 0)}`);
    if (bedMin != null) lines.push(`Genelde ${hhmm(bedMin)} civarında yatıyorsun.${ek(gunler?.uyku ?? 0)}`);
  }
  if (profile.best && yeter(gunler?.kayit ?? 0)) {
    // Uyku saatine düşen "verimli saat" anlamsızdır
    const uykuda = (h: number) => {
      if (bedMin == null || wakeMin == null) return false;
      const m = h * 60;
      const bas = bedMin % 1440;
      const son = wakeMin % 1440;
      return bas > son ? m >= bas || m < son : m >= bas && m < son;
    };
    if (!(gunler && (uykuda(profile.best.startHour) || uykuda(profile.best.endHour)))) {
      lines.push(`En verimli saatlerin ${pad(profile.best.startHour)}:00–${pad(profile.best.endHour)}:00.${ek(gunler?.kayit ?? 0)}`);
    }
  }
  const slow = profile.estimates.find((e) => e.n >= (gunler ? TWIN_EN_AZ_GUN : 3) && e.ratio >= 1.15);
  if (slow) lines.push(`${groupLabel(slow)} işleri tahminden %${Math.round((slow.ratio - 1) * 100)} uzun sürüyor.${gunler ? ` (${slow.n} kayda göre)` : ""}`);
  if (profile.completion.rate != null && yeter(gunler?.kayit ?? 0)) lines.push(`Son kayıtlarda tamamlama oranın ${pct(profile.completion.rate)}.${ek(gunler?.kayit ?? 0)}`);
  if (profile.avgFocusMin > 0 && yeter(gunler?.odak ?? 0)) lines.push(`Günde ortalama ${profile.avgFocusMin} dk odaklanıyorsun.${ek(gunler?.odak ?? 0)}`);
  if (profile.postponed.length) lines.push(`En çok ertelediğin: ${profile.postponed[0].label} işleri.${gunler ? ` (${profile.postponed[0].count} ertelemeye göre)` : ""}`);
  return lines;
}

/** Akşam özetine eklenen tek cümlelik öğrenme notu; yeterli veri ya da belirgin sapma yoksa null. */
export function learningNote(estimates: TwinEstimate[], planned: boolean): string | null {
  const e = estimates
    .filter((x) => x.n >= 3 && Math.abs(x.ratio - 1) >= 0.15)
    .sort((a, b) => Math.abs(b.ratio - 1) - Math.abs(a.ratio - 1))[0];
  if (!e) return null;
  const word = e.ratio > 1 ? "uzun" : "kısa";
  const end = planned ? "yarın buna göre planladım" : "yarını buna göre planlayacağım";
  return `${groupLabel(e)} işleri tahminden %${Math.round(Math.abs(e.ratio - 1) * 100)} ${word} sürüyor, ${end}.`;
}
