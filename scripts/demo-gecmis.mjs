// Yerel demo için son 14 günün geçmişi (API geçmiş zaman damgası yazamadığı için doğrudan yerel PGlite'a).
// YALNIZCA data/pglite üzerinde ve geliştirme sunucusu KAPALIYKEN çalıştırılır.
//   node scripts/demo-gecmis.mjs            → geçmiş kayıtlarını yazar
//   node scripts/demo-gecmis.mjs plan-saati → bugünkü sabah planı saatini 13:40'a çeker
import path from "node:path";
import { PGlite, types } from "@electric-sql/pglite";

process.env.TZ = "Europe/Istanbul";
const root = path.resolve(import.meta.dirname, "..");
const db = new PGlite(path.join(root, "data", "pglite"), { parsers: { [types.INT8]: (v) => Number(v) } });
const q = async (sql, params = []) => {
  let i = 0;
  return (await db.query(sql.replace(/\?/g, () => `$${++i}`), params)).rows;
};

const MIN = 60_000;
const H = 3_600_000;
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const atDay = (off, h, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + off);
  d.setHours(h, m, 0, 0);
  return d;
};
const uid = () => crypto.randomUUID();

// sabit tohumlu rastgele sayı (her çalıştırmada aynı veri)
let seed = 20261204;
const rnd = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pickOne = (a) => a[Math.floor(rnd() * a.length)];
const between = (a, b) => a + rnd() * (b - a);

if (process.argv[2] === "plan-saati") {
  await q("UPDATE daily_plans SET planned_at = ? WHERE user_id = 'owner' AND date = ?", [atDay(0, 13, 40).toISOString(), ymd(new Date())]);
  console.log("sabah planı saati güncellendi");
  await db.close();
  process.exit(0);
}

const [melih] = await q("SELECT id FROM users WHERE username = 'melih'");
const [esma] = await q("SELECT id FROM users WHERE username = 'esma'");
const ME = melih.id;
const tasks = await q(
  `SELECT t.id, t.title, t.energy, t.duration_min, COALESCE(p.area, 'genel') AS area FROM tasks t LEFT JOIN projects p ON p.id = t.project_id WHERE t.user_id = ?`,
  [ME],
);
const byTitle = (t) => tasks.find((x) => x.title === t);

// --- tamamlanan görevler (tamamlanma günü: bugünden kaç gün önce) ---
const bitenler = {
  "Proje önerisini yaz": 13,
  "Teknoloji yığınını seç": 12,
  "Veri setini topla": 11,
  "CI hattını kur": 9,
  "Haftalık raporu gönder": 4,
  "Temizlik malzemesi al": 3,
  "Tatil tarihlerini belirle": 2,
  "Kütüphane kartını yenile": 1,
};
const doneAt = new Map();
for (const [title, ago] of Object.entries(bitenler)) {
  const t = byTitle(title);
  const when = atDay(-ago, 15, 20 + Math.floor(rnd() * 40));
  doneAt.set(t.id, ago);
  await q("UPDATE tasks SET status = 'done', completed_at = ?, created_at = ? WHERE id = ?", [when.toISOString(), atDay(-ago - 6, 10).toISOString(), t.id]);
}
const doneTasks = tasks.filter((t) => doneAt.has(t.id));
const openTasks = tasks.filter((t) => !doneAt.has(t.id));

// --- kayan işler: erteleme sayaçları ---
const ertele = { "Literatür taraması": 5, "Alan adını yenile": 4, "Portfolyo ana sayfa tasarımı": 3, "Doktor randevusu al": 6, "Bitirme raporu giriş bölümü": 3 };
for (const [title, n] of Object.entries(ertele)) {
  await q("INSERT INTO task_user (user_id, task_id, postponed) VALUES (?, ?, ?) ON CONFLICT (user_id, task_id) DO UPDATE SET postponed = excluded.postponed", [ME, byTitle(title).id, n]);
}
const [faturaT] = await q("SELECT id FROM tasks WHERE title = 'Faturaları öde'");
await q("INSERT INTO task_user (user_id, task_id, postponed) VALUES (?, ?, 3) ON CONFLICT (user_id, task_id) DO UPDATE SET postponed = 3", [esma.id, faturaT.id]);

// --- gün kayıtları: düzensiz uyanma saatleri, bazı günler gece yarısından sonra bitiyor ---
const baslangic = [[8, 30], [11, 0], [13, 15], [9, 45], [12, 30], [10, 15], [14, 0], [8, 50], [11, 40], [13, 5], [9, 20], [12, 10], [10, 45], [11, 30]];
const bitis = [[23, 50], [1, 10], [2, 30], [23, 20], [1, 45], [0, 20], [3, 0], [22, 40], [0, 50], [2, 15], [23, 30], [1, 20], [0, 40], [1, 10]];
const gunler = [];
for (let i = 0; i < 14; i++) {
  const off = i - 14; // -14 … -1
  const [sh, sm] = baslangic[i];
  const [eh, em] = bitis[i];
  const start = atDay(off, sh, sm);
  let end = atDay(off, eh, em);
  if (end <= start) end = atDay(off + 1, eh, em);
  gunler.push({ off, date: ymd(start), start, end });
  await q(
    "INSERT INTO day_state (user_id, date, day_start_ms, day_end_ms) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, date) DO UPDATE SET day_start_ms = excluded.day_start_ms, day_end_ms = excluded.day_end_ms",
    [ME, ymd(start), start.getTime(), end.getTime()],
  );
  await q(
    "INSERT INTO daily_plans (user_id, date, planned_at) VALUES (?, ?, ?) ON CONFLICT (user_id, date) DO UPDATE SET planned_at = excluded.planned_at",
    [ME, ymd(start), new Date(start.getTime() + 25 * MIN).toISOString()],
  );
}

// --- planlanan bloklar, sonuçları ve odak oturumları ---
const AUTO = "Planlayıcı tarafından otomatik planlandı.";
const CARPAN = { okul: 1.5, yazilim: 1.4, is: 1.2, kisisel: 1.0, genel: 1.15 };
const olasilik = (h) => {
  if (h >= 10 && h < 17) return [0.78, 0.14];
  if (h >= 17 && h < 20) return [0.55, 0.2];
  if (h >= 6 && h < 10) return [0.4, 0.2];
  return [0.35, 0.25];
};
let nBlok = 0;
let nOdak = 0;
for (const g of gunler) {
  const adet = 2 + Math.floor(rnd() * 3); // 2-4 blok
  let cursor = g.start.getTime() + between(60, 110) * MIN;
  for (let k = 0; k < adet; k++) {
    const tahmin = pickOne([30, 45, 45, 60, 60, 90, 120]);
    const planned = Math.round((tahmin * 1.25) / 5) * 5;
    if (cursor + planned * MIN > g.end.getTime() - 30 * MIN) break;
    const start = new Date(Math.round(cursor / (15 * MIN)) * 15 * MIN);
    const h = start.getHours();
    const [pDone, pPart] = olasilik(h);
    const r = rnd();
    let outcome = r < pDone ? "done" : r < pDone + pPart ? "partial" : "skipped";
    // Son 7 günde yapılmadı/yarım kalan bloklar yalnızca sonradan biten işlere bağlanır (yoksa kayan iş önerisine karışır).
    const sonHafta = g.off >= -7;
    let pool = openTasks.concat(doneTasks);
    if (outcome !== "done" && sonHafta) {
      pool = doneTasks.filter((t) => doneAt.get(t.id) <= -g.off);
      if (!pool.length) outcome = "done";
    }
    if (outcome === "done" && sonHafta) pool = openTasks.concat(doneTasks.filter((t) => doneAt.get(t.id) <= -g.off));
    const t = pickOne(pool);
    const end = new Date(start.getTime() + planned * MIN);
    const evId = uid();
    await q(
      `INSERT INTO events (id, user_id, calendar_id, title, description, location, start, "end", start_ms, end_ms, all_day, task_id, auto_plan, dirty, deleted, created_at, updated_at)
       VALUES (?, ?, 'local:plan', ?, ?, '', ?, ?, ?, ?, 0, ?, 1, 0, 0, ?, ?)`,
      [evId, ME, t.title, AUTO, start.toISOString(), end.toISOString(), start.getTime(), end.getTime(), t.id, start.toISOString(), start.toISOString()],
    );
    const enerji = t.energy ?? (t.duration_min >= 90 ? "derin" : "hafif");
    let actual = 0;
    if (outcome === "done") actual = Math.max(10, Math.min(Math.round(planned * 1.08), Math.round(tahmin * (CARPAN[t.area] ?? 1.15) * between(0.9, 1.1))));
    else if (outcome === "partial") actual = Math.round((planned * between(0.35, 0.6)) / 5) * 5;
    await q(
      `INSERT INTO block_outcomes (id, user_id, event_id, task_id, planned_min, actual_min, estimate_min, outcome, energy, start_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uid(), ME, evId, t.id, planned, actual, tahmin, outcome, enerji, start.getTime(), end.toISOString()],
    );
    if (actual > 0) {
      await q("INSERT INTO focus_sessions (id, user_id, task_id, started_at, minutes, abandoned) VALUES (?, ?, ?, ?, ?, 0)", [
        uid(), ME, t.id, new Date(start.getTime() + Math.round(between(1, 6)) * MIN).toISOString(), actual,
      ]);
      nOdak++;
    }
    nBlok++;
    cursor = end.getTime() + between(30, 75) * MIN;
  }
  // blok dışı kısa odak oturumları ve yarıda bırakılanlar
  if (rnd() < 0.5) {
    const t = pickOne(openTasks);
    const s = new Date(g.start.getTime() + between(5, 9) * H);
    await q("INSERT INTO focus_sessions (id, user_id, task_id, started_at, minutes, abandoned) VALUES (?, ?, ?, ?, ?, 0)", [uid(), ME, t.id, s.toISOString(), pickOne([20, 25, 25, 40])]);
    nOdak++;
  }
  if (rnd() < 0.2) {
    const t = pickOne(openTasks);
    await q("INSERT INTO focus_sessions (id, user_id, task_id, started_at, minutes, abandoned) VALUES (?, ?, ?, ?, ?, 1)", [
      uid(), ME, t.id, new Date(g.start.getTime() + 4 * H).toISOString(), 6,
    ]);
  }
}

// --- gün sonu kapanış notları ve ruh hali ---
const notlar = {
  "-1": "Öğleden sonra toparladım, akşam dağıldı. Yarın derin işi sabaha koy.",
  "-2": "Rapor için iyi bir gündü, danışman dönüşü bekliyorum.",
  "-3": "Gece geç yattım, ertesi gün verim düştü. Uyku saatine dikkat.",
  "-5": "Divizyon işi uzadı, bitirme için vakit kalmadı.",
  "-8": "Planın yarısı oldu ama kod tarafı ilerledi.",
  "-10": "Ders + iş yoğundu, sadece küçük işleri bitirdim.",
};
for (const [off, text] of Object.entries(notlar)) {
  const date = ymd(atDay(Number(off), 12));
  await q(
    "INSERT INTO journal (user_id, date, content, mood, updated_at) VALUES (?, ?, ?, NULL, ?) ON CONFLICT (user_id, date) DO UPDATE SET content = excluded.content",
    [ME, `kapanis-${date}`, text, atDay(Number(off) + 1, 1).toISOString()],
  );
  await q("UPDATE daily_plans SET closed_at = ? WHERE user_id = ? AND date = ?", [atDay(Number(off) + 1, 0, 30).toISOString(), ME, date]);
}
for (let off = -7; off <= -1; off++) {
  await q("INSERT INTO journal (user_id, date, content, mood, updated_at) VALUES (?, ?, '', ?, ?) ON CONFLICT (user_id, date) DO NOTHING", [
    ME, ymd(atDay(off, 12)), 2 + Math.floor(rnd() * 4), atDay(off, 23).toISOString(),
  ]);
}

console.log(`geçmiş yazıldı: ${gunler.length} gün, ${nBlok} blok, ${nOdak} odak oturumu`);
await db.close();
