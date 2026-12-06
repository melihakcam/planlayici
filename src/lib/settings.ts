import { all, batch } from "./db";
import type { TwinOverrides } from "./engine/twin";
import { sehirKonumu, type Konum } from "./konum";
import { DEFAULT_THEME, isThemeId, type ThemeId } from "./tema";

export type Settings = {
  workStart: string; // "09:00"
  workEnd: string; // "22:00"
  workDays: string; // "12345" (0 = Pazar)
  timeZone: string;
  defaultDuration: number;
  bufferMin: number;
  planDays: number;
  reminderMin: number;
  weekStart: number;
  pomodoroFocus: number;
  pomodoroBreak: number;
  pomodoroLong: number;
  /** Yeni etkinliklerin ve otomatik planlanan görevlerin yazılacağı takvim */
  planCalendarId: string;
  /**
   * Güne özel planlama saatleri (0 = Pazar). null olan gün planlanmaz; anahtar yoksa
   * workStart/workEnd/workDays kullanılır.
   */
  daySchedule: Record<string, { start: string; end: string } | null> | null;
  /** Yapılmadan geçen zaman bloklarını otomatik olarak sonraki boşluğa kaydır */
  autoReschedule: boolean;
  /** Bir güne yerleştirilecek görev bloklarının üst sınırı (dakika) — aşırı dolu günleri önler */
  dailyMaxMinutes: number;
  /** Günlük odak hedefi (dakika) — Bugün sayfasındaki halka */
  dailyFocusGoal: number;
  /** Dönem bilgisi: ders programı bu aralıkta, sınav haftaları hariç oluşturulur */
  semesterStart: string | null;
  semesterEnd: string | null;
  examWeeks: { name: string; start: string; end: string; skipClasses: boolean }[];
  /** Sabit iş/mesai bloğu: bu günlerde bu saatler dolu sayılır (bitiş başlangıçtan önceyse ertesi güne sarkar) */
  jobBlock: { days: string; start: string; end: string } | null;
  /** Belirli bir gündeki tek seferlik vardiyalar; Google'daki "İş"/"Vardiya" etkinlikleri de vardiya sayılır */
  shifts: { date: string; start: string; end: string }[];
  /** İşe ve okula gidiş-dönüş için ayrılacak yol süresi (dk) */
  travelWorkMin: number;
  travelSchoolMin: number;
  /** Hava durumu için şehir; konumu kaydederken bulunur */
  city: string;
  cityPos: Konum | null;
  /** 90 dk kesintisiz çalışmadan sonraki uzun mola (dk) */
  longBreakMin: number;
  /** Genel uyku saatleri; geçmiş yoksa uyku penceresi bunlara göre hesaplanır */
  sleep: { bedtime: string; wake: string };
  /** Dijital ikiz kartında elle düzeltilen değerler; öğrenilen profilin önüne geçer */
  twin: TwinOverrides;
  /** "Güne başla"dan sonra planlanan uyanıklık süresi (saat) */
  wakeHours: number;
  /**
   * Planlama modu: "oneri" (varsayılan) önerir, sen onaylarsın; "otomatik" planı kendisi kurar/günceller,
   * her değişikliği bildirir ve 24 saat boyunca tek dokunuşla geri almana izin verir.
   */
  planMode: "oneri" | "otomatik";
  /** Renk teması (mor, okyanus, gunbatimi, orman) */
  theme: ThemeId;
  /** Telefon bildirimleri */
  notify: {
    /** Ders ya da vardiya için evden çıkış saati */
    exit: boolean;
    /** Çalışma oturumu başlarken */
    sessions: boolean;
    /** Ders ve kurstan kaç dakika önce (0 = kapalı) */
    classesMin: number;
    /** Diğer takvim etkinliklerinden kaç dakika önce (0 = kapalı) */
    eventsMin: number;
    /** Son tarihler: önceki akşam 20:00 ve o gün 09:00 */
    deadlines: boolean;
    /** ClickUp'tan yeni iş eklendiğinde */
    clickupNew: boolean;
    /** Gmail ve Slack'ten gelen kutusuna yeni öğe düştüğünde */
    inboxNew: boolean;
    /** "Yarını planla" hatırlatma saati ("" = kapalı) */
    planTime: string;
    /** Sabah özeti (Güne başla'dan sonra) */
    morning: boolean;
    /** Gün içi durum: iki saat (özne gün başladıktan en az 1 saat sonra), boş = kapalı */
    status: boolean;
    statusTimes: [string, string];
    /** Akşam özeti ve saati */
    evening: boolean;
    eveningTime: string;
    /** Otomatik planlanan blok bitince "Bitti / Yarım / Yapmadım" */
    blockEnd: boolean;
    /** Bitişten 5 dk önce "toparlan" */
    wrapUp: boolean;
    /** Gün içinde kısa boşluk oluşunca iş öner */
    gaps: boolean;
    /** Pazar haftalık gözden geçirme saati ("" = kapalı) */
    reviewTime: string;
    /** Sessiz saatler; gün başlatılmış ve sürüyorsa (düzensiz uyku) uyanık sayılır, bildirim gelir */
    quiet: { from: string; to: string } | null;
    /** Güne başla basılmadıysa özet ve plan bildirimlerinin başlayabileceği en geç saat */
    latestWake: string;
  };
};

export const DEFAULT_SETTINGS: Settings = {
  workStart: "09:00",
  workEnd: "22:00",
  workDays: "0123456",
  timeZone: process.env.APP_TIMEZONE || "Europe/Istanbul",
  defaultDuration: 60,
  bufferMin: 10,
  planDays: 7,
  reminderMin: 10,
  weekStart: 1,
  pomodoroFocus: 25,
  pomodoroBreak: 5,
  pomodoroLong: 15,
  planCalendarId: "primary",
  daySchedule: null,
  autoReschedule: false,
  dailyMaxMinutes: 240,
  dailyFocusGoal: 120,
  semesterStart: null,
  semesterEnd: null,
  examWeeks: [],
  jobBlock: null,
  shifts: [],
  travelWorkMin: 0,
  travelSchoolMin: 0,
  city: "",
  cityPos: null,
  longBreakMin: 15,
  sleep: { bedtime: "23:30", wake: "08:00" },
  twin: {},
  wakeHours: 16,
  planMode: "oneri",
  theme: DEFAULT_THEME,
  notify: {
    exit: true,
    sessions: true,
    classesMin: 10,
    eventsMin: 10,
    deadlines: true,
    clickupNew: true,
    inboxNew: true,
    planTime: "21:30",
    morning: true,
    status: true,
    statusTimes: ["13:00", "17:00"],
    evening: true,
    eveningTime: "21:00",
    blockEnd: true,
    wrapUp: false,
    gaps: false,
    reviewTime: "19:00",
    quiet: { from: "00:30", to: "07:30" },
    latestWake: "11:00",
  },
};

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const hmOr = (v: unknown, d: string) => (typeof v === "string" && HM.test(v) ? v : d);
const flag = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const int = (v: unknown, d: number, max: number) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(0, Math.round(Number(v)))) : d);

export function normalizeSleep(raw: unknown): Settings["sleep"] {
  const d = DEFAULT_SETTINGS.sleep;
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { bedtime: hmOr(r.bedtime, d.bedtime), wake: hmOr(r.wake, d.wake) };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export function normalizeShifts(raw: unknown): Settings["shifts"] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object")
    .filter((x) => typeof x.date === "string" && DATE.test(x.date))
    .map((x) => ({ date: String(x.date), start: hmOr(x.start, "09:00"), end: hmOr(x.end, "17:00") }))
    .slice(0, 60);
}

/** Dijital ikiz düzeltmeleri: kısa anahtar/değer çiftleri; sayılar ve saat metinleri saklanır. */
export function normalizeTwin(raw: unknown): Settings["twin"] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: TwinOverrides = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 80)) {
    if (!/^[a-zA-Z0-9:_-]{1,80}$/.test(k)) continue;
    if (typeof v === "string" && v.length <= 120) out[k] = v;
    else if (Number.isFinite(Number(v))) out[k] = Number(v);
  }
  return out;
}

/** Bildirim ayarlarını varsayılanlarla birleştirir ve doğrular (eski kayıtlarda yeni alanlar yoktur). */export function normalizeNotify(raw: unknown): Settings["notify"] {
  const d = DEFAULT_SETTINGS.notify;
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const q = r.quiet === null ? null : r.quiet && typeof r.quiet === "object" ? (r.quiet as Record<string, unknown>) : undefined;
  const st = Array.isArray(r.statusTimes) ? r.statusTimes : [];
  return {
    exit: flag(r.exit, d.exit),
    sessions: flag(r.sessions, d.sessions),
    classesMin: int(r.classesMin, d.classesMin, 120),
    eventsMin: int(r.eventsMin, d.eventsMin, 1440),
    deadlines: flag(r.deadlines, d.deadlines),
    clickupNew: flag(r.clickupNew, d.clickupNew),
    inboxNew: flag(r.inboxNew, d.inboxNew),
    planTime: r.planTime === "" ? "" : hmOr(r.planTime, d.planTime),
    morning: flag(r.morning, d.morning),
    status: flag(r.status, d.status),
    statusTimes: [hmOr(st[0], d.statusTimes[0]), hmOr(st[1], d.statusTimes[1])],
    evening: flag(r.evening, d.evening),
    eveningTime: hmOr(r.eveningTime, d.eveningTime),
    blockEnd: flag(r.blockEnd, d.blockEnd),
    wrapUp: flag(r.wrapUp, d.wrapUp),
    gaps: flag(r.gaps, d.gaps),
    reviewTime: r.reviewTime === "" ? "" : hmOr(r.reviewTime, d.reviewTime),
    quiet: q === null ? null : q === undefined ? d.quiet : { from: hmOr(q.from, d.quiet!.from), to: hmOr(q.to, d.quiet!.to) },
    latestWake: hmOr(r.latestWake, d.latestWake),
  };
}

/** Bir günün planlama penceresi; o gün planlanmayacaksa null. */
export function dayWindow(s: Settings, weekday: number): { start: string; end: string } | null {
  const custom = s.daySchedule?.[String(weekday)];
  if (s.daySchedule && String(weekday) in s.daySchedule) return custom ?? null;
  return s.workDays.includes(String(weekday)) ? { start: s.workStart, end: s.workEnd } : null;
}

export async function getSettings(): Promise<Settings> {
  const rows = await all<{ key: string; value: string }>("SELECT key, value FROM settings WHERE user_id = @me");
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (r.key in DEFAULT_SETTINGS) out[r.key] = JSON.parse(r.value);
  }
  // Saat dilimi sunucu ortamından gelir (APP_TIMEZONE); sunucu hesaplarıyla tutarlı kalmalı.
  out.timeZone = DEFAULT_SETTINGS.timeZone;
  out.notify = normalizeNotify(out.notify);
  out.sleep = normalizeSleep(out.sleep);
  out.shifts = normalizeShifts(out.shifts);
  out.twin = normalizeTwin(out.twin);
  if (out.planMode !== "otomatik") out.planMode = "oneri";
  if (!isThemeId(out.theme)) out.theme = DEFAULT_THEME;
  return out as Settings;
}

export async function saveSettings(patch: Partial<Settings>) {
  const clean: Partial<Settings> = { ...patch };
  if (clean.notify !== undefined) clean.notify = normalizeNotify(clean.notify);
  if (clean.sleep !== undefined) clean.sleep = normalizeSleep(clean.sleep);
  if (clean.shifts !== undefined) clean.shifts = normalizeShifts(clean.shifts);
  if (clean.twin !== undefined) clean.twin = normalizeTwin(clean.twin);
  if (clean.planMode !== undefined && clean.planMode !== "otomatik" && clean.planMode !== "oneri") throw new Error("Geçersiz planlama modu");
  if (clean.theme !== undefined && !isThemeId(clean.theme)) throw new Error("Geçersiz tema");
  // Konum istemciden alınmaz; şehir değiştiğinde (ya da henüz bulunamadıysa) yeniden aranır.
  delete clean.cityPos;
  if (clean.city !== undefined) {
    clean.city = String(clean.city).trim().slice(0, 80);
    const cur = await getSettings();
    if (clean.city !== cur.city || (clean.city && !cur.cityPos)) clean.cityPos = await sehirKonumu(clean.city);
  }
  await batch(
    Object.entries(clean)
      .filter(([k, v]) => k in DEFAULT_SETTINGS && v !== undefined)
      .map(([k, v]) => ({
        sql: "INSERT INTO settings (user_id, key, value) VALUES (@me, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value",
        args: [k, JSON.stringify(v)],
      })),
  );
  return getSettings();
}
