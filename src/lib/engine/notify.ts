/**
 * Bildirim zamanlaması: sessiz saatler ve "uyanmadan önce bildirim yok" kuralı (saf işlevler).
 * Saatler çalışan sürecin yerel saatine göre yorumlanır.
 */
export type Quiet = { from: string; to: string };

/** "07:30" → gün içi dakika; geçersizse null */
export function hmToMin(s: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

const minOfDay = (ms: number) => {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
};

/** Sessiz saat aralığında mı? Gece yarısını aşan aralık (00:30–07:30 ya da 23:00–07:00) desteklenir; aralık yoksa false. */
export function inQuiet(ms: number, quiet: Quiet | null | undefined): boolean {
  if (!quiet) return false;
  const from = hmToMin(quiet.from);
  const to = hmToMin(quiet.to);
  if (from === null || to === null || from === to) return false;
  const t = minOfDay(ms);
  return from < to ? t >= from && t < to : t >= from || t < to;
}

export type AllowInput = {
  now: number;
  quiet: Quiet | null;
  /** "Güne başla" basılmadıysa bildirimlerin başlayabileceği en geç uyanma saati ("11:00") */
  latestWake: string;
  /** Geçerli öznel günün kaydı; yoksa null */
  day: { startMs: number; endMs: number | null } | null;
  wakeHours: number;
  /**
   * true: özet/son tarih/plan gibi bildirimler; Güne başla'dan önce (en geç uyanma saatine kadar) gitmez.
   * false: zamanı kritik olanlar (ders, oturum, blok bitişi); yalnızca sessiz saatlere uyar.
   */
  strict: boolean;
};

/** Gün kaydı hâlâ açık mı (kullanıcı uyanık ve günü başlatmış)? */
export function dayActive(day: AllowInput["day"], now: number, wakeHours: number): boolean {
  if (!day || day.startMs > now) return false;
  const end = day.endMs && day.endMs > day.startMs ? day.endMs : day.startMs + wakeHours * 3_600_000;
  return now < end;
}

/**
 * Şu an bildirim gönderilebilir mi?
 *  - Gün başlatılmış ve sürüyorsa kullanıcı uyanıktır: sessiz saat olsa bile gönderilir (düzensiz uyku).
 *  - Aksi halde sessiz saatte gönderilmez.
 *  - strict ise, bugün Güne başla'ya basılmadıkça en geç uyanma saatinden önce gönderilmez.
 */
export function notifyAllowed(i: AllowInput): boolean {
  if (dayActive(i.day, i.now, i.wakeHours)) return true;
  if (inQuiet(i.now, i.quiet)) return false;
  if (i.strict) {
    const started = Boolean(i.day && i.day.startMs <= i.now);
    const wake = hmToMin(i.latestWake);
    if (!started && wake !== null && minOfDay(i.now) < wake) return false;
  }
  return true;
}
