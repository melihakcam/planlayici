// Yerel demo verisi: yalnızca uygulamanın kendi HTTP API'si üzerinden yazar.
// Kullanım (sunucu 3200 portunda çalışırken):
//   node scripts/demo-seed.mjs temel   → hesaplar, ayarlar, projeler, dersler, görevler, gelen kutusu
//   node scripts/demo-seed.mjs bugun   → bugünün durumu (güne başla, sabah planı, kaçan bloklar)
// Geçmiş kayıtlar için scripts/demo-gecmis.mjs kullanılır (sunucu kapalıyken).
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const BASE = process.env.DEMO_URL || "http://127.0.0.1:3200";
const root = path.resolve(import.meta.dirname, "..");
const tmp = path.join(root, "data", "demo-tmp");

// --- kimlik bilgileri (data/demo-giris.txt) ---
const giris = fs.readFileSync(path.join(root, "data", "demo-giris.txt"), "utf8");
const pick = (re) => giris.match(re)?.[1]?.trim();
const PASS = { melih: pick(/^melih \/ (.+)$/m), esma: pick(/^esma \/ (.+)$/m) };
const SETUP = pick(/^kurulum anahtari: (.+)$/m);

// --- istemci: çerez saklayan basit fetch ---
function client() {
  let cookie = "";
  const call = async (url, opts = {}) => {
    const method = opts.method ?? (opts.body !== undefined ? "POST" : "GET");
    const res = await fetch(BASE + url, {
      method,
      headers: { ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}), cookie },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) cookie = c.split(";")[0];
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${data.error ?? ""}`);
    return data;
  };
  return call;
}

async function bekle() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(BASE + "/api/giris");
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("Sunucu yanıt vermiyor");
}

// --- Türkçe hızlı ekleme ayrıştırıcısı: uygulamanın kendi parse.ts dosyası derlenip kullanılır ---
async function parser() {
  fs.mkdirSync(tmp, { recursive: true });
  for (const f of ["parse", "client"]) {
    const src = fs.readFileSync(path.join(root, "src", "lib", `${f}.ts`), "utf8");
    const out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
    fs.writeFileSync(path.join(tmp, `${f}.mjs`), out.replace(/from "\.\/client"/g, 'from "./client.mjs"'));
  }
  return (await import(path.join(tmp, "parse.mjs").replace(/\\/g, "/").replace(/^([A-Za-z]):/, "file:///$1:"))).parseTask;
}

const MIN = 60_000;
const pad = (n) => String(n).padStart(2, "0");
const at = (h, m = 0, dayOffset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(h, m, 0, 0);
  return d;
};

// ---------------------------------------------------------------------------
async function temel() {
  const parseTask = await parser();
  const mel = client();
  const esm = client();

  // 1) hesaplar
  const need = await mel("/api/giris");
  if (need.needsSetup) {
    await mel("/api/giris", { body: { setup: true, setupToken: SETUP, username: "melih", displayName: "Melih", password: PASS.melih } });
    await mel("/api/kullanicilar", { body: { username: "esma", displayName: "Esma", password: PASS.esma } });
  } else {
    await mel("/api/giris", { body: { username: "melih", password: PASS.melih } });
  }
  await esm("/api/giris", { body: { username: "esma", password: PASS.esma } });
  const { users } = await mel("/api/kullanicilar");
  const idOf = (u) => users.find((x) => x.username === u).id;
  console.log("hesaplar:", users.map((u) => u.username).join(", "));

  // 2) ayarlar
  await mel("/api/settings", {
    method: "PUT",
    body: {
      workStart: "09:00",
      workEnd: "23:30",
      workDays: "0123456",
      dailyMaxMinutes: 240,
      dailyFocusGoal: 150,
      bufferMin: 10,
      wakeHours: 16,
      semesterStart: "2026-09-21",
      semesterEnd: "2027-01-17",
      jobBlock: { days: "123", start: "09:00", end: "13:00" },
      examWeeks: [{ name: "Final haftası", start: "2027-01-04", end: "2027-01-10", skipClasses: true }],
    },
  });
  await esm("/api/settings", { method: "PUT", body: { workStart: "10:00", workEnd: "22:00", dailyMaxMinutes: 300, wakeHours: 15 } });

  // 3) ders programı (bu hafta: Salı, Perşembe, Cuma)
  for (const c of [
    { name: "Yazılım Mühendisliği", code: "BIL301", instructor: "Dr. Kaya", room: "B-204", weekday: 2, start_time: "14:00", end_time: "15:40" },
    { name: "Veri Tabanı Yönetimi", code: "BIL305", instructor: "Doç. Dr. Aydın", room: "A-112", weekday: 4, start_time: "10:00", end_time: "11:40" },
    { name: "Bitirme Projesi Semineri", code: "BIL499", instructor: "Dr. Yıldız", room: "Lab-3", weekday: 5, start_time: "13:30", end_time: "15:10" },
  ]) await mel("/api/courses", { body: c });
  console.log("ders takvimi:", await mel("/api/courses/generate", { body: {} }));

  // 4) projeler
  const proj = {};
  const mk = async (key, p) => (proj[key] = (await mel("/api/projects", { body: p })).id);
  await mk("bitirme", { name: "Bitirme projesi", color: "#4f46e5", area: "okul", weekly_hours: 8, deadline: "2027-01-12", notes: "Öğrenci başarı tahmini; danışman Dr. Yıldız." });
  await mk("divizyon", { name: "Divizyon iş", color: "#0891b2", area: "is", weekly_hours: 12, notes: "Mesai dışı ek işler." });
  await mk("site", { name: "Kişisel site", color: "#16a34a", area: "yazilim", weekly_hours: 3 });
  await mk("ev", { name: "Ev işleri", color: "#f59e0b", area: "kisisel", weekly_hours: 0, shared: 1 });
  await mk("tatil", { name: "Tatil planı", color: "#ec4899", area: "kisisel", weekly_hours: 0, shared: 1, notes: "Yılbaşı sonrası kısa kaçamak." });
  const tagMap = { bitirme: "bitirme", divizyon: "divizyon", site: "site", ev: "ev", tatil: "tatil" };

  // 5) görevler: hızlı ekleme metinleri
  const hizli = [
    // Bitirme projesi
    "Literatür taraması yarın 2 saat derin #Bitirme",
    "Bitirme raporu giriş bölümü cumartesi 3 saat derin !1 #Bitirme",
    "Anket sorularını hazırla pazartesi 90dk derin #Bitirme",
    "Danışmana ara rapor gönder salı 30dk !2 #Bitirme",
    "Model sonuçlarını tabloya dök perşembe 1 saat #Bitirme",
    // Divizyon iş
    "API testlerini yaz 90dk !2 derin #Divizyon",
    "Müşteri toplantı notlarını derle bugün 45dk hafif #Divizyon",
    "Deploy betiğini düzelt çarşamba 2 saat derin !1 #Divizyon",
    "Kod incelemesi yap bugün 60dk #Divizyon",
    "Sprint planını hazırla pazartesi 1 saat #Divizyon",
    // Kişisel site
    "Portfolyo ana sayfa tasarımı 2 saat derin #Site",
    "Blog yazısı taslağı 1 saat #Site",
    "Alan adını yenile pazar 15dk hafif !3 #Site",
    // Ev işleri (ortak)
    "Market alışverişi esma ile cumartesi 45dk #Ev",
    "Çamaşırları katla bugün 30dk hafif #Ev",
    "Faturaları öde pazartesi 20dk hafif ikimiz #Ev",
    "Banyoyu temizle cumartesi 40dk esma #Ev",
    // Tatil planı (ortak)
    "Otel araştırması 1 saat esma ile #Tatil",
    "Uçak biletlerine bak çarşamba 45dk ikimiz #Tatil",
    "Tatil bütçesini çıkar 30dk melih #Tatil",
    // projesiz
    "Ders sunumunu hazırla yarın 2 saat derin !2",
    "Doktor randevusu al 10dk hafif",
    "Spor çantasını hazırla bugün 15dk hafif",
    // geçmişte bitecekler (geçmiş betiği tamamlanma tarihlerini yazar)
    "Proje önerisini yaz 2 saat derin #Bitirme",
    "Veri setini topla 90dk #Bitirme",
    "CI hattını kur 2 saat derin #Divizyon",
    "Teknoloji yığınını seç 1 saat #Divizyon",
    "Temizlik malzemesi al 30dk ikimiz #Ev",
    "Tatil tarihlerini belirle 20dk ikimiz #Tatil",
    "Kütüphane kartını yenile 15dk hafif",
    "Haftalık raporu gönder 30dk #Divizyon",
  ];
  let n = 0;
  for (const text of hizli) {
    const p = parseTask(text);
    const key = p.project ? tagMap[p.project.toLocaleLowerCase("tr")] : null;
    const assignee = p.assignee ? (p.assignee === "ikimiz" ? "ikimiz" : idOf(p.assignee)) : null;
    await mel("/api/tasks", {
      body: {
        title: p.title,
        due: p.due,
        priority: p.priority ?? 4,
        duration_min: p.duration ?? 30,
        project_id: key ? proj[key] : null,
        repeat: p.repeat,
        time_pref: p.timePref,
        energy: p.energy,
        assignee,
      },
    });
    n++;
  }
  console.log("görev:", n);

  // Esma'nın kendi işleri
  for (const t of [
    { title: "Staj raporunu bitir", priority: 2, duration_min: 120, energy: "derin", due: ymdOff(2) },
    { title: "Kütüphaneden kitapları iade et", duration_min: 30 },
    { title: "Annemi ara", duration_min: 20, energy: "hafif" },
  ]) await esm("/api/tasks", { body: t });

  // 6) gelen kutusu: işlenmemiş notlar, biri paylaş kaynaklı
  const gk = (text, source, ago) => mel("/api/inbox", { body: { text, source, created_at: new Date(Date.now() - ago * 60 * MIN).toISOString() } });
  await gk("Hocaya anket için e-posta at", "yakala", 50);
  await gk("https://example.org/makale-yapay-zeka-egitim — okunacak", "paylas", 130);
  await gk("kargo takip numarasını kontrol et", "yakala", 300);
  await gk("Esma ile hafta sonu sinema bakalım", "kisayol", 1500);
  await gk("pil değişimi için saatçiye uğra", "yakala", 2900);
  console.log("gelen kutusu: 5");
}

function ymdOff(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ---------------------------------------------------------------------------
async function bugun() {
  const mel = client();
  await mel("/api/giris", { body: { username: "melih", password: PASS.melih } });
  const AUTO = "Planlayıcı tarafından otomatik planlandı.";

  // Güne başla: bugün 13:15
  await mel("/api/gun", { body: { action: "start", at: at(13, 15).getTime() } });

  const tasks = await mel("/api/tasks");
  const by = (t) => tasks.find((x) => x.title === t && x.status === "todo");

  // Öğleden sonra yerleşmiş bloklar: biri bitti, ikisi kaçtı
  const blok = async (title, h, m, dk) => {
    const t = by(title);
    const s = at(h, m);
    return mel("/api/events", {
      body: { title: t.title, taskId: t.id, start: s.toISOString(), end: new Date(s.getTime() + dk * MIN).toISOString(), calendarId: "local:plan", auto: true, description: AUTO },
    });
  };
  const b1 = await blok("Literatür taraması", 15, 30, 60);
  await blok("API testlerini yaz", 17, 0, 90);
  await blok("Kod incelemesi yap", 19, 30, 60);
  // Birinci blok için odak oturumu ve sonuç
  await mel("/api/focus", { body: { taskId: by("Literatür taraması").id, minutes: 52, startedAt: at(15, 33).toISOString() } });
  await mel("/api/blok", { body: { eventId: b1.id, outcome: "done" } });

  // Sabah planı: seçilen işler bugüne ayrılır, en önemli 3'ü işaretlenir (boş saatlere de yerleşir)
  const pid = (t) => by(t)?.id;
  const topIds = [pid("API testlerini yaz"), pid("Müşteri toplantı notlarını derle"), pid("Kod incelemesi yap")].filter(Boolean);
  const taskIds = [...topIds, pid("Çamaşırları katla"), pid("Spor çantasını hazırla")].filter(Boolean);
  const r = await mel("/api/plan", { body: { taskIds, topIds } });
  console.log("sabah planı:", JSON.stringify(r).slice(0, 200));
}

const faz = process.argv[2];
await bekle();
if (faz === "temel") await temel();
else if (faz === "bugun") await bugun();
else console.log("Kullanım: node scripts/demo-seed.mjs temel|bugun");
