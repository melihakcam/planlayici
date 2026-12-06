import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";

/**
 * Sunucudaki tüm tarih hesapları (gün başı, haftanın günü, çalışma saatleri) yerel saate göre yapılır.
 * Vercel UTC'de çalıştığı için saat dilimini burada sabitliyoruz; Node çalışma anında TZ değişikliğini uygular.
 */
process.env.TZ = process.env.APP_TIMEZONE || "Europe/Istanbul";

/**
 * Tek kullanıcı döneminde tüm satırların user_id değeri. İlk oluşturulan hesap bu id'yi alır;
 * böylece mevcut veriler taşınmadan ilk kullanıcıya ait olur.
 */
export const FIRST_USER_ID = "owner";

// ---------------------------------------------------------------------------
// Geçerli kullanıcı. Rota sarmalayıcısı (http.ts) isteği runAs ile çalıştırır;
// lib işlevleri me() ile kimin adına çalıştığını bilir, SQL'de ise "@me" yazılır.
// ---------------------------------------------------------------------------

declare global {
  // eslint-disable-next-line no-var
  var __planlayiciUser: AsyncLocalStorage<string> | undefined;
}
const userStore = () => (globalThis.__planlayiciUser ??= new AsyncLocalStorage<string>());

/** fn'i verilen kullanıcı adına çalıştırır. */
export const runAs = <T>(userId: string, fn: () => Promise<T>): Promise<T> => userStore().run(userId, fn);

/** Geçerli kullanıcının id'si; kullanıcı bağlamı yoksa hata verir (veri sızıntısını önler). */
export function me(): string {
  const id = userStore().getStore();
  if (!id) throw new Error("Giriş gerekli");
  return id;
}

const SCHEMA_VERSION = 21;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings (
  user_id TEXT NOT NULL DEFAULT 'owner',
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);
CREATE TABLE IF NOT EXISTS google_account (
  user_id TEXT PRIMARY KEY DEFAULT 'owner',
  email TEXT, name TEXT, picture TEXT,
  access_token TEXT, refresh_token TEXT, expires_at BIGINT,
  last_sync TEXT, last_error TEXT
);
CREATE TABLE IF NOT EXISTS calendars (
  user_id TEXT NOT NULL DEFAULT 'owner',
  id TEXT NOT NULL,
  summary TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#4f46e5',
  access_role TEXT NOT NULL DEFAULT 'owner',
  is_primary INTEGER NOT NULL DEFAULT 0,
  selected INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'owner',
  calendar_id TEXT NOT NULL DEFAULT 'primary',
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  start TEXT NOT NULL,
  "end" TEXT NOT NULL,
  start_ms BIGINT NOT NULL,
  end_ms BIGINT NOT NULL,
  all_day INTEGER NOT NULL DEFAULT 0,
  color_id TEXT,
  reminder_min INTEGER,
  google_id TEXT,
  recurring_event_id TEXT,
  recurrence TEXT,
  series_id TEXT,
  task_id TEXT,
  dirty INTEGER NOT NULL DEFAULT 0,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, calendar_id, google_id)
);
CREATE INDEX IF NOT EXISTS idx_events_range ON events(user_id, start_ms, end_ms);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'owner',
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'owner',
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  priority INTEGER NOT NULL DEFAULT 4,
  due TEXT,
  duration_min INTEGER NOT NULL DEFAULT 30,
  status TEXT NOT NULL DEFAULT 'todo',
  repeat TEXT,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  parent_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  event_id TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE TABLE IF NOT EXISTS habits (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'owner',
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '✅',
  color TEXT NOT NULL DEFAULT '#6366f1',
  days TEXT NOT NULL DEFAULT '0123456',
  target INTEGER NOT NULL DEFAULT 1,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS habit_logs (
  habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (habit_id, date)
);
CREATE TABLE IF NOT EXISTS focus_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'owner',
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  started_at TEXT NOT NULL,
  minutes INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS journal (
  user_id TEXT NOT NULL DEFAULT 'owner',
  date TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  mood INTEGER,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, date)
);
`;

/** Gelecekteki şema değişiklikleri buraya sürüm sırasıyla eklenir. */
const MIGRATIONS: Record<number, string> = {
  // Son tarihli hazırlık işleri, kendiliğinden plana girecek işler ve sabah enerji cevabı
  21: `
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS kind TEXT;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS units INTEGER;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS course_id TEXT;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS auto_queue INTEGER NOT NULL DEFAULT 0;
    CREATE TABLE IF NOT EXISTS day_energy (
      user_id TEXT NOT NULL,
      date TEXT NOT NULL,
      level TEXT NOT NULL,
      PRIMARY KEY (user_id, date)
    );
  `,
  // Gün şablonları: kullanıcının kendi şablonları ve şablon uygulanmış günler
  20: `
    CREATE TABLE IF NOT EXISTS day_templates (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS day_template_days (
      user_id TEXT NOT NULL,
      date TEXT NOT NULL,
      name TEXT NOT NULL,
      content TEXT NOT NULL,
      PRIMARY KEY (user_id, date)
    );
  `,
  // Uzun işler varsayılan olarak parçalanır; kullanıcı "bölünmez" derse tek blok kalır.
  18: `
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS no_split INTEGER NOT NULL DEFAULT 0;
  `,
  // faz5 için ayrıldı
  // Ayrılmış: hiçbir sürümde kullanılmadı (Faz 5 şeması 17 numarada)
  14: "SELECT 1",
  // Her yerden yakalama: kişisel yakalama anahtarları (yalnızca özet saklanır), gelen kutusunda bağlantı ve link bilgisi
  15: `
    CREATE TABLE IF NOT EXISTS capture_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      prefix TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      last_used_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_capture_tokens_user ON capture_tokens(user_id);
    ALTER TABLE inbox_items ADD COLUMN IF NOT EXISTS url TEXT;
    ALTER TABLE inbox_items ADD COLUMN IF NOT EXISTS info TEXT;
    CREATE INDEX IF NOT EXISTS idx_inbox_source ON inbox_items(user_id, source, created_at);
  `,
  // Güvenlik ve kişiye özel gün planı: oturum sürümü, hesap kotası, giriş denemeleri, görev-gün tablosu.
  // tasks.planned_date / top_date sütunları korunur ama artık kullanılmaz; değerler task_day'e kopyalanır.
  10: `
    ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS slot INTEGER;
    UPDATE users SET slot = s.rn FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) AS rn FROM users) s
      WHERE users.id = s.id AND users.slot IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_slot ON users(slot);
    CREATE TABLE IF NOT EXISTS login_attempts (
      key TEXT PRIMARY KEY,
      fails INTEGER NOT NULL DEFAULT 0,
      window_start BIGINT NOT NULL,
      locked_until BIGINT NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS task_day (
      user_id TEXT NOT NULL,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      kind TEXT NOT NULL,
      PRIMARY KEY (user_id, task_id, kind)
    );
    CREATE INDEX IF NOT EXISTS idx_task_day_date ON task_day(user_id, kind, date);
    INSERT INTO task_day (user_id, task_id, date, kind)
      SELECT user_id, id, planned_date, 'planned' FROM tasks WHERE planned_date IS NOT NULL
      ON CONFLICT DO NOTHING;
    INSERT INTO task_day (user_id, task_id, date, kind)
      SELECT user_id, id, top_date, 'top' FROM tasks WHERE top_date IS NOT NULL
      ON CONFLICT DO NOTHING;
  `,
  // Gerçekçi planlama: güne başla kaydı, blok sonuçları (bitti/yarım/yapmadım), erteleme sayacı
  12: `
    CREATE TABLE IF NOT EXISTS day_state (
      user_id TEXT NOT NULL,
      date TEXT NOT NULL,
      day_start_ms BIGINT NOT NULL,
      day_end_ms BIGINT,
      PRIMARY KEY (user_id, date)
    );
    CREATE TABLE IF NOT EXISTS block_outcomes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      task_id TEXT,
      planned_min INTEGER NOT NULL,
      actual_min INTEGER NOT NULL DEFAULT 0,
      estimate_min INTEGER NOT NULL DEFAULT 0,
      outcome TEXT NOT NULL,
      energy TEXT,
      start_ms BIGINT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_block_outcomes_event ON block_outcomes(user_id, event_id);
    CREATE INDEX IF NOT EXISTS idx_block_outcomes_task ON block_outcomes(user_id, task_id);
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS postponed INTEGER NOT NULL DEFAULT 0;
  `,
  // Kişiye özel erteleme sayacı ve tahmin (ortak görevlerde herkesin kendi verisi) + otomatik blok işareti
  13: `
    CREATE TABLE IF NOT EXISTS task_user (
      user_id TEXT NOT NULL,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      postponed INTEGER NOT NULL DEFAULT 0,
      duration_min INTEGER,
      PRIMARY KEY (user_id, task_id)
    );
    INSERT INTO task_user (user_id, task_id, postponed)
      SELECT user_id, id, postponed FROM tasks WHERE postponed > 0
      ON CONFLICT DO NOTHING;
    ALTER TABLE events ADD COLUMN IF NOT EXISTS auto_plan INTEGER NOT NULL DEFAULT 0;
    UPDATE events SET auto_plan = 1 WHERE auto_plan = 0 AND task_id IS NOT NULL AND description LIKE '%Planlayıcı tarafından otomatik planlandı.%';
    CREATE INDEX IF NOT EXISTS idx_events_auto_plan ON events(user_id, end_ms) WHERE auto_plan = 1 AND deleted = 0;
  `,
  // Bağlantılar (Gmail, Drive, Notion, ClickUp, Slack): şifreli kimlik bilgisi, imleç ve alınan öğelerin kaydı
  16: `
    CREATE TABLE IF NOT EXISTS connections (
      user_id TEXT NOT NULL,
      service TEXT NOT NULL,
      credentials TEXT NOT NULL,
      config TEXT NOT NULL DEFAULT '{}',
      cursor TEXT,
      last_sync_ms BIGINT,
      last_attempt_ms BIGINT,
      last_error TEXT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, service)
    );
    CREATE TABLE IF NOT EXISTS connector_items (
      user_id TEXT NOT NULL,
      service TEXT NOT NULL,
      external_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      local_id TEXT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, service, external_id)
    );
    ALTER TABLE inbox_items ADD COLUMN IF NOT EXISTS url TEXT;
  `,
  // Otomatik plan: geri alma görüntüleri (24 saat) ve günün özetleri (sabah / gün içi / akşam)
  17: `
    CREATE TABLE IF NOT EXISTS plan_undo (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      label TEXT NOT NULL,
      snapshot TEXT NOT NULL,
      created_ms BIGINT NOT NULL,
      expires_ms BIGINT NOT NULL,
      used_ms BIGINT
    );
    CREATE INDEX IF NOT EXISTS idx_plan_undo_user ON plan_undo(user_id, created_ms);
    CREATE TABLE IF NOT EXISTS briefs (
      user_id TEXT NOT NULL,
      date TEXT NOT NULL,
      kind TEXT NOT NULL,
      content TEXT NOT NULL,
      created_ms BIGINT NOT NULL,
      PRIMARY KEY (user_id, date, kind)
    );
    CREATE INDEX IF NOT EXISTS idx_briefs_user ON briefs(user_id, created_ms);
    -- Geri alınan otomatik yeniden planın blokları: otomatik mod bunları bir daha kendiliğinden taşımaz
    CREATE TABLE IF NOT EXISTS plan_hold (
      user_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      created_ms BIGINT NOT NULL,
      PRIMARY KEY (user_id, event_id)
    );
  `,
  // Gelen kutusu: yakalanan her şey önce buraya düşer; görevde enerji etiketi
  11: `
    CREATE TABLE IF NOT EXISTS inbox_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      text TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'yakala',
      created_at TEXT NOT NULL,
      processed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_inbox_user ON inbox_items(user_id, processed_at);
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS energy TEXT;
  `,
  // İki kullanıcı + ortak alan: mevcut satırların user_id değeri 'owner'dır ve ilk hesaba aittir.
  9: `
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    ALTER TABLE projects ADD COLUMN IF NOT EXISTS shared INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS assignee TEXT;
    ALTER TABLE google_account ADD COLUMN IF NOT EXISTS needs_reconnect INTEGER NOT NULL DEFAULT 0;
    UPDATE google_account SET needs_reconnect = 1 WHERE refresh_token IS NULL AND last_error IS NOT NULL;
    ALTER TABLE push_log ADD COLUMN IF NOT EXISTS user_id TEXT;
    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id);
    CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);
    ALTER TABLE settings ALTER COLUMN user_id DROP DEFAULT;
    ALTER TABLE google_account ALTER COLUMN user_id DROP DEFAULT;
    ALTER TABLE calendars ALTER COLUMN user_id DROP DEFAULT;
    ALTER TABLE events ALTER COLUMN user_id DROP DEFAULT;
    ALTER TABLE projects ALTER COLUMN user_id DROP DEFAULT;
    ALTER TABLE tasks ALTER COLUMN user_id DROP DEFAULT;
    ALTER TABLE habits ALTER COLUMN user_id DROP DEFAULT;
    ALTER TABLE focus_sessions ALTER COLUMN user_id DROP DEFAULT;
    ALTER TABLE journal ALTER COLUMN user_id DROP DEFAULT;
    ALTER TABLE push_subscriptions ALTER COLUMN user_id DROP DEFAULT;
    ALTER TABLE week_projects ALTER COLUMN user_id DROP DEFAULT;
    ALTER TABLE daily_plans ALTER COLUMN user_id DROP DEFAULT;
    ALTER TABLE courses ALTER COLUMN user_id DROP DEFAULT;
  `,
  // Telefon bildirimleri (Web Push): abonelikler, gönderim kaydı, alışkanlık hatırlatma aralığı
  8: `
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'owner',
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS push_log (
      key TEXT PRIMARY KEY,
      sent_at TEXT NOT NULL
    );
    ALTER TABLE habits ADD COLUMN IF NOT EXISTS remind_every INTEGER;
    ALTER TABLE habits ADD COLUMN IF NOT EXISTS remind_start TEXT NOT NULL DEFAULT '09:00';
    ALTER TABLE habits ADD COLUMN IF NOT EXISTS remind_end TEXT NOT NULL DEFAULT '23:00';
  `,
  // Haftalık proje seçimi: bu hafta hangi projeye kaç oturum (45 dk) çalışılacak
  7: `
    CREATE TABLE IF NOT EXISTS week_projects (
      user_id TEXT NOT NULL DEFAULT 'owner',
      week TEXT NOT NULL,
      project_id TEXT NOT NULL,
      sessions INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, week, project_id)
    );
  `,
  // Gün planlama: proje alanları/hedefleri, görevlerin gün seçimi, günlük plan kayıtları
  2: `
    ALTER TABLE projects ADD COLUMN IF NOT EXISTS area TEXT NOT NULL DEFAULT 'kisisel';
    ALTER TABLE projects ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
    ALTER TABLE projects ADD COLUMN IF NOT EXISTS deadline TEXT;
    ALTER TABLE projects ADD COLUMN IF NOT EXISTS weekly_hours REAL NOT NULL DEFAULT 0;
    ALTER TABLE projects ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '';
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS planned_date TEXT;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS top_date TEXT;
    CREATE TABLE IF NOT EXISTS daily_plans (
      user_id TEXT NOT NULL DEFAULT 'owner',
      date TEXT NOT NULL,
      planned_at TEXT,
      note TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (user_id, date)
    );
  `,
  // Google'a gönderilmeyen, yalnızca uygulamada duran takvim (ör. okul ders programı)
  3: `
    INSERT INTO calendars (id, summary, color, access_role, is_primary, selected)
    VALUES ('local:okul', 'Okul Ders Programı', '#3f51b5', 'local', 0, 1)
    ON CONFLICT (user_id, id) DO NOTHING;
  `,
  4: `
    INSERT INTO calendars (id, summary, color, access_role, is_primary, selected)
    VALUES ('local:kurs', 'Kurslar', '#0b8043', 'local', 0, 1)
    ON CONFLICT (user_id, id) DO NOTHING;
  `,
  // Günlük plan blokları ve kişisel etkinlikler: yalnızca uygulamada
  5: `
    INSERT INTO calendars (id, summary, color, access_role, is_primary, selected)
    VALUES ('local:plan', 'Kişisel Plan', '#7c3aed', 'local', 0, 1)
    ON CONFLICT (user_id, id) DO NOTHING;
  `,
  // v2: iş bölme + zaman tercihi, akşam kapanışı, odak fidanı, ders programı
  6: `
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS chunk_min INTEGER;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS time_pref TEXT;
    ALTER TABLE daily_plans ADD COLUMN IF NOT EXISTS closed_at TEXT;
    ALTER TABLE daily_plans ADD COLUMN IF NOT EXISTS reflection TEXT NOT NULL DEFAULT '';
    ALTER TABLE focus_sessions ADD COLUMN IF NOT EXISTS abandoned INTEGER NOT NULL DEFAULT 0;
    CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'owner',
      name TEXT NOT NULL,
      code TEXT NOT NULL DEFAULT '',
      instructor TEXT NOT NULL DEFAULT '',
      room TEXT NOT NULL DEFAULT '',
      weekday INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `,
};

// ---------------------------------------------------------------------------
// Sürücüler: DATABASE_URL varsa PostgreSQL (Supabase), yoksa yerel PGlite.
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;
type Stmt = { text: string; params: unknown[] };
type Driver = {
  query(s: Stmt): Promise<{ rows: Row[]; count: number }>;
  tx(stmts: Stmt[]): Promise<void>;
  exec(sql: string): Promise<void>;
  /** Geçişleri tek işlemde ve kilit altında çalıştırır (aynı anda açılan iki sunucu çakışmasın). */
  locked(fn: (d: Driver) => Promise<void>): Promise<void>;
  /** Kilit başkasındaysa fn çalışmaz ve false döner; kilit işlem bitince (hata olsa bile) bırakılır. */
  tryLock(key: number, fn: () => Promise<void>): Promise<boolean>;
};

/**
 * Aynı anda en fazla `limit` iş çalıştırır. postgres.js tüm bağlantılar meşgulken sorguları
 * aynı bağlantıya art arda (pipelining) yollar; Supabase'in havuzlayıcısı (Supavisor) bunda
 * takılıyor. Sorguları bağlantı sayısı kadar sınırlayarak buna hiç izin vermiyoruz.
 */
function limiter(limit: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= limit) await new Promise<void>((r) => queue.push(r));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      queue.shift()?.();
    }
  };
}

const PG_MAX = 5;

async function postgresDriver(url: string): Promise<Driver> {
  const { default: postgres } = await import("postgres");
  const slot = limiter(PG_MAX);
  const sql = postgres(url, {
    // Supabase bağlantı havuzu (transaction modu) hazır sorguları desteklemez.
    prepare: false,
    max: PG_MAX,
    idle_timeout: 20,
    connect_timeout: 15,
    // BIGINT (ms zaman damgaları, COUNT) değerlerini sayı olarak al.
    types: { bigint: { to: 20, from: [20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) } },
  });
  const self: Driver = {
    query: ({ text, params }) =>
      slot(async () => {
        const r = await sql.unsafe(text, params as never[]);
        return { rows: r as unknown as Row[], count: r.count ?? 0 };
      }),
    tx: (stmts) =>
      slot(async () => {
        await sql.begin(async (t) => {
          for (const s of stmts) await t.unsafe(s.text, s.params as never[]);
        });
      }),
    exec: (text) =>
      slot(async () => {
        await sql.unsafe(text);
      }),
    locked: (fn) =>
      slot(async () => {
        await sql.begin(async (t) => {
          await t.unsafe("SELECT pg_advisory_xact_lock(727274)");
          const inTx: Driver = {
            query: async ({ text, params }) => {
              const r = await t.unsafe(text, params as never[]);
              return { rows: r as unknown as Row[], count: r.count ?? 0 };
            },
            tx: async (stmts) => {
              for (const s of stmts) await t.unsafe(s.text, s.params as never[]);
            },
            exec: async (text) => {
              await t.unsafe(text);
            },
            locked: (inner) => inner(inTx),
            tryLock: async (_key, f) => {
              await f();
              return true;
            },
          };
          await fn(inTx);
        });
      }),
    tryLock: async (key, fn) => {
      // Havuz dostu: oturum kilidi yerine işlem kilidi; işlem tüm fn süresince açık kalır.
      let got = false;
      await sql.begin(async (t) => {
        const r = await t.unsafe("SELECT pg_try_advisory_xact_lock($1) AS ok", [key] as never[]);
        got = Boolean((r[0] as { ok?: boolean } | undefined)?.ok);
        if (got) await fn();
      });
      return got;
    },
  };
  return self;
}

async function pgliteDriver(): Promise<Driver> {
  const { PGlite, types } = await import("@electric-sql/pglite");
  const dir = path.join(process.cwd(), "data", "pglite");
  fs.mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir, { parsers: { [types.INT8]: (v: string) => Number(v) } });
  const tutulan = new Set<number>();
  const self: Driver = {
    async query({ text, params }) {
      const r = await db.query<Row>(text, params);
      return { rows: r.rows, count: r.affectedRows ?? 0 };
    },
    async tx(stmts) {
      await db.transaction(async (t) => {
        for (const s of stmts) await t.query(s.text, s.params);
      });
    },
    async exec(text) {
      await db.exec(text);
    },
    // PGlite tek süreçte çalışır; geçişler için kilit gerekmez. tryLock yine de süreç içinde tutulur: aynı anda
    // gelen iki istek (ör. düğme ile zamanlayıcı) await aralarında iç içe geçip blokları iki kez yazmasın.
    locked: (fn) => fn(self),
    tryLock: async (key, fn) => {
      if (tutulan.has(key)) return false;
      tutulan.add(key);
      try {
        await fn();
      } finally {
        tutulan.delete(key);
      }
      return true;
    },
  };
  return self;
}

async function migrate(d: Driver) {
  // Şema güncelse tek ucuz sorguyla çık: CREATE TABLE IF NOT EXISTS her soğuk başlangıçta çalışmasın.
  try {
    const cur = await d.query({ text: "SELECT version FROM schema_version LIMIT 1", params: [] });
    if (cur.rows.length && Number(cur.rows[0].version) >= SCHEMA_VERSION) return;
  } catch {
    // schema_version yok: yeni veritabanı, tam kuruluma geç
  }
  await d.locked(runMigrations);
}

async function runMigrations(d: Driver) {
  await d.exec(SCHEMA);
  const r = await d.query({ text: "SELECT version FROM schema_version LIMIT 1", params: [] });
  let v = r.rows.length ? Number(r.rows[0].version) : 0;
  if (v === 0) {
    // Yeni veritabanı: temel şema 1. sürümdür, sonraki geçişler aşağıda uygulanır.
    v = 1;
    await d.query({ text: "INSERT INTO schema_version (version) VALUES ($1)", params: [v] });
  }
  while (v < SCHEMA_VERSION) {
    v++;
    if (MIGRATIONS[v]) await d.exec(MIGRATIONS[v]);
    await d.query({ text: "UPDATE schema_version SET version = $1", params: [v] });
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __planlayiciDb: Promise<Driver> | undefined;
}

function driver() {
  return (globalThis.__planlayiciDb ??= (async () => {
    const url = process.env.DATABASE_URL;
    const d = url ? await postgresDriver(url) : await pgliteDriver();
    await migrate(d);
    return d;
  })().catch((e) => {
    globalThis.__planlayiciDb = undefined; // sonraki istekte yeniden dene
    throw e;
  }));
}

// ---------------------------------------------------------------------------
// Sorgu yardımcıları. SQL'de "?" (dizi) ya da "@ad" (nesne) parametreleri kullanılır;
// PostgreSQL'in $1, $2 biçimine burada çevrilir.
// ---------------------------------------------------------------------------

export type Args = Record<string, unknown> | unknown[];

const fix = (v: unknown) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v);

function toPg(sql: string, args?: Args): Stmt {
  // "@me" her iki biçimde de geçerli kullanıcının id'sine bağlanır.
  if (!args || Array.isArray(args)) {
    const list = args ?? [];
    let i = 0;
    let text = sql.replace(/\?/g, () => `$${++i}`);
    const params = list.map(fix);
    if (/@me\b/.test(text)) {
      params.push(me());
      text = text.replace(/@me\b/g, `$${params.length}`);
    }
    return { text, params };
  }
  const names: string[] = [];
  const text = sql.replace(/@([a-zA-Z_][a-zA-Z0-9_]*)/g, (_, n: string) => {
    let idx = names.indexOf(n);
    if (idx < 0) idx = names.push(n) - 1;
    return `$${idx + 1}`;
  });
  return { text, params: names.map((n) => (n === "me" && !("me" in args) ? me() : fix(args[n]))) };
}

export async function all<T = Row>(sql: string, args?: Args): Promise<T[]> {
  return (await (await driver()).query(toPg(sql, args))).rows as T[];
}

export async function get<T = Row>(sql: string, args?: Args): Promise<T | undefined> {
  return (await all<T>(sql, args))[0];
}

export async function run(sql: string, args?: Args) {
  return { changes: (await (await driver()).query(toPg(sql, args))).count };
}

/** Aynı anda yalnızca bir çalıştırıcı olsun: kilit alınamazsa fn çalışmaz ve false döner (PGlite'ta kilit gerekmez). */
export async function tryLock(key: number, fn: () => Promise<void>): Promise<boolean> {
  return (await driver()).tryLock(key, fn);
}

/** Birden fazla yazma işlemini tek atomik işlemde çalıştırır. */
export async function batch(stmts: { sql: string; args?: Args }[]) {
  if (!stmts.length) return;
  await (await driver()).tx(stmts.map((s) => toPg(s.sql, s.args)));
}

export const uid = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();

/** Yerel saate göre YYYY-MM-DD */
export function ymd(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function parseYmd(s: string) {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}
