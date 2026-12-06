import webpush from "web-push";
import { buildConnectorNotifications } from "./connectors/notify";
import type { ImportBatch } from "./connectors/types";
import { addDays, all, FIRST_USER_ID, get, me, nowIso, parseYmd, run, runAs, tryLock, ymd } from "./db";
import { cikisMesaji } from "./engine/cikis";
import { inQuiet, notifyAllowed } from "./engine/notify";
import { listEvents } from "./events";
import { sabitProgram } from "./program";
import { getDayState } from "./gun";
import { generateBrief, getBrief, type BriefKey } from "./ozet";
import { weekRange } from "./projects";
import { selfHeal } from "./scheduler";
import { currentGap } from "./bosluk";
import { applyQueue } from "./kuyruk";
import { distributeWeek } from "./sessions";
import { getSettings } from "./settings";
import { pruneUndo } from "./undo";
import { autoTomorrow } from "./yarin";
import { ASSIGNED_TO_ME, VISIBLE } from "./visibility";
import { listUsers } from "./users";

/**
 * Telefon bildirimleri (Web Push). Dış bir zamanlayıcı (cron-job.org) /api/tick'i
 * 5 dakikada bir çağırır; o ana kadar zamanı gelmiş bildirimler gönderilir.
 * Her bildirim push_log'a anahtarıyla yazılır, böylece aynı şey iki kez gitmez.
 */
const M = 60_000;
/** Zamanlayıcı gecikse bile kaçırılmasın diye geriye dönük bakılan süre */
const LOOKBACK = 12 * M;
/**
 * Sessiz saat ya da "Güne başla'dan önce" kuralı yüzünden ertelenen özet/plan bildirimleri bu süre boyunca
 * (izin çıkınca) gönderilebilir; anahtar sayesinde yine de bir kez gider.
 */
const WIDE_LOOKBACK = 3 * 60 * M;
const STATUS_LOOKBACK = 90 * M;
/** Otomatik yeniden plan: bitişi bu kadar önce geçmiş yanıtsız bloklar kayan iş sayılır (yanıt vermesi için süre) */
const AUTO_GRACE = 90 * M;

export const pushReady = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

function configure() {
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:planlayici@example.com",
    process.env.VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
}

type Sub = { endpoint: string; p256dh: string; auth: string };
/** blockEventId doluysa bildirim "Bitti / Yarım / Yapmadım" düğmeleriyle gider (service worker sonucu kaydeder). */
export type PushMessage = { title: string; body: string; url?: string; tag?: string; blockEventId?: string };
/** strict: özet/plan/son tarih gibi (Güne başla'dan önce gitmez); değilse yalnızca sessiz saatlere uyar */
type Queued = PushMessage & { key: string; strict: boolean; lookback?: number };

export async function subscribe(s: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  await run(
    `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at) VALUES (?, @me, ?, ?, ?)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
    [s.endpoint, s.keys.p256dh, s.keys.auth, nowIso()],
  );
}

export const unsubscribe = (endpoint: string) => run("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = @me", [endpoint]);

/** Geçerli kullanıcının kayıtlı cihazlarına gönderir; süresi dolmuş abonelikleri siler. */
export async function sendToAll(msg: PushMessage) {
  if (!pushReady()) return 0;
  configure();
  const subs = await all<Sub>("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = @me");
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), {
        TTL: 3600,
      });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await unsubscribe(s.endpoint);
    }
  }
  return sent;
}

/**
 * Bağlantı eşitlemesinde yeni gelen işleri/öğeleri bildirir. Yalnızca bağlantının sahibine (geçerli kullanıcı)
 * gider; tercihlere ve sessiz saatlere uyar. Sessiz saatte gönderilmez, biriktirilmez.
 */
export async function notifyConnectorImports(batches: ImportBatch[], now = Date.now()): Promise<number> {
  if (!batches.length) return 0;
  try {
    const n = (await getSettings()).notify;
    if (inQuiet(now, n.quiet)) return 0;
    const messages = buildConnectorNotifications(batches, { clickupNew: n.clickupNew, inboxNew: n.inboxNew });
    let sent = 0;
    for (const m of messages) sent += await sendToAll(m);
    return sent;
  } catch (e) {
    console.error("[bağlantı bildirimi]", (e as Error).message);
    return 0;
  }
}

/** Anahtar daha önce kullanılmadıysa kaydeder ve true döner (aynı bildirim iki kez gitmesin). */
async function claim(key: string) {
  const r = await all<{ key: string }>(
    "INSERT INTO push_log (key, user_id, sent_at) VALUES (?, @me, ?) ON CONFLICT (key) DO NOTHING RETURNING key",
    [`${me()}:${key}`, nowIso()],
  );
  return r.length > 0;
}

const at = (date: string, hhmm: string) => {
  const d = parseYmd(date);
  const [h, m] = hhmm.split(":").map(Number);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};
const dueAt = (t: number, now: number, look = LOOKBACK) => t <= now && t > now - look;
const hm = (ms: number) => new Date(ms).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });

const tomorrowOf = (date: string) => ymd(addDays(parseYmd(date), 1));

/** Bu anahtarla daha önce bildirim gönderildi mi? (gereksiz hesaplamayı önlemek için) */
const sent = async (key: string) => Boolean(await get("SELECT 1 FROM push_log WHERE key = ?", [`${me()}:${key}`]));

const TICK_LOCK = 727275;

/** Tüm kullanıcılar için şu an gönderilmesi gereken bildirimleri yollar. Aynı anda ikinci bir tick çalışmaz. */
export async function tick(now = Date.now()): Promise<{ due: number; sent: number; skipped?: boolean }> {
  let result = { due: 0, sent: 0 };
  const got = await tryLock(TICK_LOCK, async () => {
    result = await tickAll(now);
  });
  return got ? result : { due: 0, sent: 0, skipped: true };
}

async function tickAll(now: number) {
  let dueCount = 0;
  let sent = 0;
  // Hesap yoksa (ilk kurulum beklenirken) eski tek kullanıcılı verinin sahibi "owner" için çalışır.
  const users = await listUsers();
  for (const u of users.length ? users : [{ id: FIRST_USER_ID, username: FIRST_USER_ID }]) {
    try {
      const r = await runAs(u.id, () => tickUser(now));
      dueCount += r.due;
      sent += r.sent;
    } catch (e) {
      console.error("[tick]", u.username, (e as Error).message);
    }
  }
  // Eski gönderim kayıtlarını temizle
  if (new Date(now).getMinutes() < 5) {
    await run("DELETE FROM push_log WHERE sent_at < ?", [new Date(now - 3 * 864e5).toISOString()]);
    await pruneUndo(now);
  }
  return { due: dueCount, sent };
}

/** Geçerli kullanıcı için bildirimleri bulur ve yollar. */
async function tickUser(now: number) {
  const s = await getSettings();
  const n = s.notify;
  const today = ymd(new Date(now));
  const tomorrow = ymd(addDays(new Date(now), 1));
  const out: Queued[] = [];
  // Öznel gün: açık bir "Güne başla" kaydı varsa onun günü (gece yarısından sonra dün olabilir)
  const day = await getDayState(now);
  const dayDate = day?.date ?? today;
  const planDate = tomorrowOf(dayDate);
  const allow = (strict: boolean) => notifyAllowed({ now, quiet: n.quiet, latestWake: n.latestWake, day, wakeHours: s.wakeHours, strict });
  const allowStrict = allow(true);

  // 1) Takvim: oturum başlangıcı, ders/kurs öncesi, diğer etkinlikler öncesi
  const events = await all<{
    id: string;
    title: string;
    location: string;
    start_ms: number;
    end_ms: number;
    calendar_id: string;
    series_id: string | null;
  }>(
    `SELECT e.id, e.title, e.location, e.start_ms, e.end_ms, e.calendar_id, e.series_id
     FROM events e JOIN calendars c ON c.id = e.calendar_id AND c.user_id = e.user_id
     WHERE e.user_id = @me AND e.deleted = 0 AND e.all_day = 0 AND c.selected = 1 AND NOT (e.auto_plan = 1 AND e.task_id IS NOT NULL) AND e.start_ms > ? AND e.start_ms < ?`,
    [now - LOOKBACK, now + 120 * M],
  );
  for (const e of events) {
    const isSession = e.series_id?.startsWith("oturum:");
    const isClass = e.calendar_id === "local:okul" || e.calendar_id === "local:kurs";
    const before = isSession ? (n.sessions ? 0 : -1) : isClass ? n.classesMin || -1 : n.eventsMin || -1;
    if (before < 0) continue;
    if (!dueAt(e.start_ms - before * M, now)) continue;
    const min = Math.round((e.end_ms - e.start_ms) / M);
    out.push(
      isSession
        ? { strict: false, key: `ev:${e.id}:${e.start_ms}`, title: `Oturum başladı: ${e.title}`, body: `${min} dakika odaklan. Bitince ${hm(e.end_ms)}'te mola.`, url: "/odak", tag: e.id }
        : {
            strict: false,
            key: `ev:${e.id}:${e.start_ms}`,
            title: `${before} dk sonra: ${e.title}`,
            body: `${hm(e.start_ms)}–${hm(e.end_ms)}${e.location ? ` · ${e.location}` : ""}`,
            url: "/takvim",
            tag: e.id,
          },
    );
  }

  // 1a0) Görev blokları: başlarken ve (istenirse) bitişten 5 dk önce
  if (n.sessions || n.wrapUp) {
    const blocks = await all<{ id: string; title: string; start_ms: number; end_ms: number }>(
      `SELECT e.id, e.title, e.start_ms, e.end_ms FROM events e JOIN tasks t ON t.id = e.task_id
       WHERE e.user_id = @me AND e.deleted = 0 AND e.all_day = 0 AND e.auto_plan = 1 AND t.status = 'todo' AND e.start_ms <= ? AND e.end_ms > ?`,
      [now, now - LOOKBACK],
    );
    for (const b of blocks) {
      const start = Number(b.start_ms);
      const end = Number(b.end_ms);
      if (n.sessions && dueAt(start, now))
        out.push({ strict: false, key: `basla:${b.id}:${start}`, title: `Şimdi: ${b.title}`, body: `${hm(start)}–${hm(end)}`, url: "/", tag: b.id });
      if (n.wrapUp && end > now && dueAt(end - 5 * M - 2 * M, now))
        out.push({ strict: false, key: `toparla:${b.id}:${end}`, title: `Toparlan: ${b.title}`, body: `${hm(end)}'te bitiyor.`, url: "/", tag: b.id });
    }
  }

  // 1a1) Kısa boşluk önerisi
  if (n.gaps && allowStrict) {
    try {
      const gap = await currentGap(now);
      if (gap)
        out.push({ strict: true, key: `bosluk:${Math.floor(gap.end / M)}`, title: `${gap.dakika} dk'n var`, body: gap.items[0].title, url: "/", tag: "bosluk" });
    } catch (e) {
      console.error("[tick] boşluk", (e as Error).message);
    }
  }

  // 1a2) Pazar haftalık gözden geçirme
  if (n.reviewTime && new Date(now).getDay() === 0 && dueAt(at(today, n.reviewTime), now, WIDE_LOOKBACK) && allowStrict)
    out.push({ strict: true, key: `gozden:${today}`, title: "Haftayı gözden geçirelim", body: "4 kısa adım: geçen hafta, taşınanlar, hedefler, sıkışık günler.", url: "/haftalik", tag: "gozden" });

  // 1a) Çıkış saati: yol süresi olan ders ya da vardiya için evden çıkmadan hemen önce
  if (n.exit) {
    try {
      const until = now + 6 * 60 * M;
      const { exits } = await sabitProgram(s, now, until, await listEvents(now - 12 * 60 * M, until));
      for (const c of exits) {
        if (c.startMs <= now || !dueAt(c.leaveMs - 5 * M, now)) continue;
        out.push({ strict: false, key: `cikis:${c.kind}:${c.startMs}`, ...cikisMesaji(c), url: "/programim", tag: `cikis-${c.startMs}` });
      }
    } catch (e) {
      console.error("[tick] çıkış hatırlatıcısı", (e as Error).message);
    }
  }

  // 1b) Otomatik planlanan görev bloğu bitti ve henüz yanıtlanmadı: tek dokunuşla Bitti / Yarım / Yapmadım
  // Hedef oturumları da aynı yanıtı ister; yanıtlanmayan oturum haftalık hedefte açık sayılır.
  const ended = !n.blockEnd ? [] : await all<{ id: string; title: string; end_ms: number }>(
    `SELECT e.id, e.title, e.end_ms FROM events e LEFT JOIN tasks t ON t.id = e.task_id
     WHERE e.user_id = @me AND e.deleted = 0 AND ((t.status = 'todo' AND e.auto_plan = 1) OR (e.task_id IS NULL AND e.series_id LIKE 'oturum:%'))
       AND e.end_ms <= ? AND e.end_ms > ?
       AND NOT EXISTS (SELECT 1 FROM block_outcomes o WHERE o.event_id = e.id AND o.user_id = @me)`,
    [now, now - LOOKBACK],
  );
  for (const e of ended) {
    out.push({
      strict: false,
      key: `blok:${e.id}`,
      title: `Bitti mi? ${e.title}`,
      body: `${hm(e.end_ms)}'te bitti. Tek dokunuşla işaretle: Bitti, Yarım ya da Yapmadım.`,
      url: "/",
      tag: `blok-${e.id}`,
      blockEventId: e.id,
    });
  }

  // 2) Son tarihler: önceki akşam 20:00 ve o gün 09:00
  if (n.deadlines) {
    const slots = [
      { when: at(today, "20:00"), date: tomorrow, label: "Yarın son gün" },
      { when: at(today, "09:00"), date: today, label: "Bugün son gün" },
    ].filter((x) => dueAt(x.when, now, WIDE_LOOKBACK));
    for (const slot of slots) {
      const [tasks, projects] = await Promise.all([
        all<{ id: string; title: string }>(`SELECT t.id, t.title FROM tasks t WHERE t.status = 'todo' AND t.due = ? AND ${VISIBLE} AND ${ASSIGNED_TO_ME}`, [slot.date]),
        all<{ id: string; name: string }>("SELECT id, name FROM projects WHERE status = 'active' AND deadline = ? AND (user_id = @me OR shared = 1)", [slot.date]),
      ]);
      const names = [...projects.map((p) => p.name), ...tasks.map((t) => t.title)];
      if (names.length)
        out.push({
          strict: true,
          key: `due:${slot.date}:${slot.label}`,
          title: `${slot.label}: ${names.length === 1 ? names[0] : `${names.length} iş`}`,
          body: names.slice(0, 5).join(" · "),
          url: "/gorevler",
          tag: `due-${slot.date}`,
        });
    }
  }

  // 3) Akşam: yarının planı (zorunlu adım). Öner modunda "Yarını planlayalım" bildirimi gider; Otomatik modda plan
  // kurulup yazılır ve bildirim "Yarının planı hazır · geri al" der.
  if (n.planTime && dueAt(at(dayDate, n.planTime), now, WIDE_LOOKBACK) && allowStrict) {
    const plan = await get<{ planned_at: string | null }>("SELECT planned_at FROM daily_plans WHERE user_id = @me AND date = ?", [planDate]);
    if (!plan?.planned_at && !(await sent(`plan:${planDate}`)) && !(await sent(`yarin:${planDate}`))) {
      let auto: Awaited<ReturnType<typeof autoTomorrow>> | null = null;
      if (s.planMode === "otomatik") {
        try {
          auto = await autoTomorrow(now);
        } catch (e) {
          console.error("[tick] otomatik yarın planı", (e as Error).message);
        }
      }
      if (auto)
        out.push({
          strict: true,
          key: `yarin:${planDate}`,
          title: "Yarının planı hazır · geri al",
          body: `${auto.count} iş yarına yerleşti. Beğenmediysen tek dokunuşla geri al.`,
          url: `/planla?sekme=yarin&geri=${auto.undoId ?? ""}`,
          tag: "plan",
        });
      else
        out.push({ strict: true, key: `plan:${planDate}`, title: "Yarını planlayalım", body: "Yarın kaçta boşsun, neye çalışacaksın? 1 dakikanı al.", url: "/planla?sekme=yarin", tag: "plan" });
    }
  }

  // 3b) Kendini onarma: kayan işler ve takvim çakışmaları düzeltilir; küçük değişiklik her modda kendiliğinden,
  // büyük değişiklik yalnızca otomatik modda yapılır. Her değişiklik tek dokunuşla geri alınabilir.
  if (allowStrict) {
    try {
      const r = await selfHeal(AUTO_GRACE, s.planMode);
      if (r && (s.planMode === "otomatik" || s.autoReschedule))
        out.push({
          strict: true,
          key: `replan:${r.undoId}`,
          title: r.small ? "Planın küçük bir kısmı güncellendi" : "Planın güncellendi",
          body: `${r.label} · geri al`,
          url: `/?geri=${r.undoId}`,
          tag: "replan",
        });
    } catch (e) {
      console.error("[tick] kendini onarma", (e as Error).message);
    }
  }

  // 3b2) Otomatik modda her gün: bekleyen işler plana girer, haftalık hedef açığı kalan günlere dağıtılır.
  if (s.planMode === "otomatik" && allowStrict) {
    try {
      const q = await applyQueue();
      if (q.count)
        out.push({ strict: true, key: `kuyruk:${q.undoId}`, title: "Yeni işler plana girdi", body: `${q.count} blok eklendi · geri al`, url: `/?geri=${q.undoId}`, tag: "kuyruk" });
      if (await claim(`hedef:${today}`)) {
        const r = await distributeWeek();
        const week = await weekRange(new Date(now));
        if (r.placed.length && ymd(week.start) === today)
          out.push({ strict: true, key: `hedef-bildirim:${today}`, title: "Haftan planlandı", body: `${r.placed.length} oturum günlere dağıtıldı.`, url: "/planla", tag: "hedef" });
      }
    } catch (e) {
      console.error("[tick] plana alma", (e as Error).message);
    }
  }

  // 3c) Özetler: sabah (Güne başla'dan sonra), gün içi (iki saat), akşam
  const started = Boolean(day && day.startMs <= now);
  const summaries: { key: string; brief: BriefKey; ok: boolean; look: number }[] = [
    { key: `sabah:${dayDate}`, brief: "sabah", ok: n.morning && started, look: 24 * 60 * M },
    ...[0, 1].map((i) => {
      const t = at(dayDate, n.statusTimes[i]);
      // Gün başladıktan en az 1 saat sonra; plan bitmiş günde gönderilmez
      return { key: `gunici:${dayDate}:${i}`, brief: (i === 0 ? "gunici1" : "gunici2") as BriefKey, ok: n.status && started && dueAt(t, now, STATUS_LOOKBACK) && t >= (day?.startMs ?? 0) + 60 * M, look: STATUS_LOOKBACK };
    }),
    { key: `aksam:${dayDate}`, brief: "aksam", ok: n.evening && dueAt(at(dayDate, n.eveningTime), now, WIDE_LOOKBACK), look: WIDE_LOOKBACK },
  ];
  for (const x of summaries) {
    if (!x.ok || !allowStrict || (await sent(x.key))) continue;
    try {
      const b = await generateBrief(x.brief, now);
      out.push({ strict: true, key: x.key, title: b.push.title, body: b.push.body, url: b.href, tag: x.brief });
    } catch (e) {
      console.error("[tick] özet", x.brief, (e as Error).message);
    }
  }

  // 4) Alışkanlıklar: belirlenen saat aralığında, hedefe ulaşılana kadar N dakikada bir
  const habits = await all<{ id: string; name: string; days: string; target: number; remind_every: number; remind_start: string; remind_end: string; count: number | null }>(
    `SELECT h.id, h.name, h.days, h.target, h.remind_every, h.remind_start, h.remind_end, l.count
     FROM habits h LEFT JOIN habit_logs l ON l.habit_id = h.id AND l.date = ?
     WHERE h.user_id = @me AND h.archived = 0 AND h.remind_every IS NOT NULL`,
    [today],
  );
  const weekday = String(new Date(now).getDay());
  for (const h of habits) {
    if (!h.days.includes(weekday) || (h.count ?? 0) >= h.target) continue;
    const start = at(today, h.remind_start);
    let end = at(today, h.remind_end);
    if (end <= start) end += 24 * 60 * M;
    if (now < start || now > end) continue;
    // Başlangıçtan itibaren her "remind_every" dakikada bir hatırlatma dilimi
    const slot = Math.floor((now - start) / (h.remind_every * M));
    if (now - (start + slot * h.remind_every * M) > LOOKBACK) continue;
    out.push({
      strict: false,
      key: `habit:${h.id}:${today}:${slot}`,
      title: h.name,
      body: h.target > 1 ? `Bugün ${h.count ?? 0}/${h.target}. Yaptıysan işaretlemeyi unutma.` : "Hatırlatma: yaptıysan işaretle.",
      url: "/aliskanliklar",
      tag: `habit-${h.id}`,
    });
  }

  let count = 0;
  for (const m of out) {
    // Sessiz saat / uyanmadan önce: gönderilmez, anahtar da harcanmaz (izin çıkınca tekrar denenir)
    if (!allow(m.strict)) continue;
    // Anahtar yokken anahtar harcanmaz; VAPID sonradan eklenirse bildirim gider
    if (!pushReady()) continue;
    if (!(await claim(m.key))) continue;
    count += await sendToAll(m);
  }
  return { due: out.length, sent: count };
}
