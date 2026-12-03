import { all, batch, get, type Args } from "./db";
import { gfetch } from "./google";
import type { CalendarRow } from "./types";

const WRITABLE = ["owner", "writer", "local"];

/** Yalnızca uygulamada duran (Google'a gönderilmeyen) takvimler "local:" ile başlar. */
export const isLocalCalendar = (id: string) => id.startsWith("local:");

type GCal = {
  id: string;
  summary?: string;
  summaryOverride?: string;
  backgroundColor?: string;
  accessRole: string;
  primary?: boolean;
  selected?: boolean;
  deleted?: boolean;
};

/** Google birincil takvimini "primary" takma adıyla saklarız; eski kayıtlar ve API ikisi de bunu kabul eder. */
const localId = (g: GCal) => (g.primary ? "primary" : g.id);

export function listCalendars() {
  return all<CalendarRow>("SELECT * FROM calendars WHERE user_id = @me ORDER BY is_primary DESC, summary");
}

export function getCalendar(id: string) {
  return get<CalendarRow>("SELECT * FROM calendars WHERE id = ? AND user_id = @me", [id]);
}

/** Takvim listesi henüz yoksa (Google bağlı değil) yazılabilir kabul edilir. */
export async function isWritable(id: string) {
  const c = await getCalendar(id);
  return !c || WRITABLE.includes(c.access_role);
}

export function calendarStmts(id: string): { sql: string; args?: Args }[] {
  return [
    {
      sql: "UPDATE tasks SET event_id = NULL WHERE event_id IN (SELECT id FROM events WHERE calendar_id = ? AND google_id IS NOT NULL AND user_id = @me)",
      args: [id],
    },
    { sql: "DELETE FROM events WHERE calendar_id = ? AND google_id IS NOT NULL AND user_id = @me", args: [id] },
  ];
}

/** Google'daki takvim listesini yerel tabloyla eşitler. */
export async function syncCalendarList() {
  const res = await gfetch<{ items: GCal[] }>("/users/me/calendarList?minAccessRole=reader&maxResults=250");
  const items = (res.items || []).filter((g) => !g.deleted);
  const existing = new Map((await listCalendars()).filter((c) => !isLocalCalendar(c.id)).map((c) => [c.id, c]));
  const seen = new Set<string>();
  const stmts: { sql: string; args?: Args }[] = [];
  for (const g of items) {
    const id = localId(g);
    seen.add(id);
    const data = {
      id,
      summary: g.summaryOverride || g.summary || id,
      color: g.backgroundColor || "#4f46e5",
      access_role: g.accessRole,
      is_primary: g.primary ? 1 : 0,
      // Yeni takvimler: birincil ve Google'da görünür olanlar seçili başlar.
      selected: existing.get(id)?.selected ?? (g.primary || g.selected ? 1 : 0),
    };
    stmts.push({
      sql: `INSERT INTO calendars (user_id, id, summary, color, access_role, is_primary, selected)
            VALUES (@me, @id, @summary, @color, @access_role, @is_primary, @selected)
            ON CONFLICT(user_id, id) DO UPDATE SET summary=@summary, color=@color, access_role=@access_role,
              is_primary=@is_primary`,
      args: data,
    });
  }
  for (const id of existing.keys()) {
    if (!seen.has(id)) stmts.push(...calendarStmts(id), { sql: "DELETE FROM calendars WHERE id = ? AND user_id = @me", args: [id] });
  }
  await batch(stmts);
}

/** Senkrona dahil etme / çıkarma. Çıkarılan takvimin yerel kopyaları silinir (Google'da kalır). */
export async function setCalendarSelected(id: string, selected: boolean) {
  await batch([
    { sql: "UPDATE calendars SET selected = ? WHERE id = ? AND user_id = @me", args: [selected ? 1 : 0, id] },
    ...(selected ? [] : calendarStmts(id)),
  ]);
}

/** Yalnızca uygulamada duran yeni bir takvim oluşturur. */
export async function createLocalCalendar(summary: string, color: string) {
  const id = `local:${crypto.randomUUID().slice(0, 8)}`;
  await batch([
    {
      sql: "INSERT INTO calendars (user_id, id, summary, color, access_role, is_primary, selected) VALUES (@me, ?, ?, ?, 'local', 0, 1)",
      args: [id, summary.trim() || "Yeni takvim", color || "#6366f1"],
    },
  ]);
  return id;
}

/** Yerel takvimin adını/rengini değiştirir. Google takvimlerinin adı Google'dan gelir. */
export async function updateLocalCalendar(id: string, input: { summary?: string; color?: string }) {
  if (!isLocalCalendar(id)) throw new Error("Google takvimlerinin adı ve rengi Google Takvim'den değiştirilir");
  await batch([
    {
      sql: "UPDATE calendars SET summary = COALESCE(?, summary), color = COALESCE(?, color) WHERE id = ? AND user_id = @me",
      args: [input.summary?.trim() || null, input.color || null, id],
    },
  ]);
}

/** Yerel takvimi ve tüm etkinliklerini siler. */
export async function deleteLocalCalendar(id: string) {
  if (!isLocalCalendar(id)) throw new Error("Google takvimleri buradan silinemez; senkrondan çıkarabilirsin");
  await batch([
    { sql: "UPDATE tasks SET event_id = NULL WHERE event_id IN (SELECT id FROM events WHERE calendar_id = ? AND user_id = @me)", args: [id] },
    { sql: "DELETE FROM events WHERE calendar_id = ? AND user_id = @me", args: [id] },
    { sql: "DELETE FROM calendars WHERE id = ? AND user_id = @me", args: [id] },
  ]);
}
