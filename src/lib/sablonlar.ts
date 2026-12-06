import { addDays, all, nowIso, run, uid, ymd } from "./db";
import { HAZIR_SABLONLAR, sablonDolu, sablonIcerik, type Sablon, type SablonIcerik } from "./engine/sablon";

type Row = { id: string; name: string; content: string };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const parse = (content: string) => sablonIcerik(JSON.parse(content));

export async function listTemplates(): Promise<Sablon[]> {
  const rows = await all<Row>("SELECT id, name, content FROM day_templates WHERE user_id = @me ORDER BY created_at");
  return [...HAZIR_SABLONLAR, ...rows.map((r) => ({ id: r.id, name: r.name, ...parse(r.content) }))];
}

/** Kullanıcının kendi şablonunu oluşturur ya da günceller (hazır şablonlar değiştirilmez, kopyası kaydedilir). */
export async function saveTemplate(input: { id?: string; name?: string; content?: unknown }) {
  const name = String(input.name ?? "").trim().slice(0, 60);
  if (!name) throw new Error("Şablona bir ad ver");
  const content = JSON.stringify(sablonIcerik(input.content));
  if (input.id && !input.id.startsWith("hazir:")) {
    const r = await run("UPDATE day_templates SET name = ?, content = ? WHERE id = ? AND user_id = @me", [name, content, input.id]);
    if (!r.changes) throw new Error("Şablon bulunamadı");
    return input.id;
  }
  const id = uid();
  await run("INSERT INTO day_templates (id, user_id, name, content, created_at) VALUES (?, @me, ?, ?, ?)", [id, name, content, nowIso()]);
  return id;
}

export const deleteTemplate = (id: string) => run("DELETE FROM day_templates WHERE id = ? AND user_id = @me", [id]);

/**
 * Şablonu bir güne uygular (günün önceki şablonunun yerine geçer). İçerik kopyalanır; şablon sonradan
 * değişse de uygulanmış gün aynı kalır. Dönen sayı, yeni sabit bloklarla çakışan planlı iş bloklarıdır.
 */
export async function applyTemplate(date: string, templateId: string) {
  if (!DATE.test(date)) throw new Error("Geçersiz tarih");
  const t = (await listTemplates()).find((x) => x.id === templateId);
  if (!t) throw new Error("Şablon bulunamadı");
  const content: SablonIcerik = { blocks: t.blocks, capacityMin: t.capacityMin, deep: t.deep };
  await run(
    `INSERT INTO day_template_days (user_id, date, name, content) VALUES (@me, ?, ?, ?)
     ON CONFLICT (user_id, date) DO UPDATE SET name = excluded.name, content = excluded.content`,
    [date, t.name, JSON.stringify(content)],
  );
  const conflicts = (await conflictingBlocks(new Map([[date, content]]))).length;
  return { date, name: t.name, conflicts };
}

/** Şablonun sabit bloklarıyla çakışan, henüz bitmemiş otomatik iş blokları */
export async function conflictingBlocks(days: Map<string, SablonIcerik>): Promise<string[]> {
  const hit = new Set<string>();
  for (const s of sablonDolu(days)) {
    const rows = await all<{ id: string }>(
      "SELECT id FROM events WHERE user_id = @me AND deleted = 0 AND auto_plan = 1 AND task_id IS NOT NULL AND start_ms < ? AND end_ms > ? AND end_ms > ?",
      [s.end, s.start, Date.now()],
    );
    for (const r of rows) hit.add(r.id);
  }
  return [...hit];
}

export const clearTemplateDay = (date: string) => run("DELETE FROM day_template_days WHERE user_id = @me AND date = ?", [date]);

/** Aralıktaki şablonlu günler. Önceki geceden sarkan bloklar için bir gün geriden başlar. */
export async function templateDays(fromMs: number, toMs: number): Promise<Map<string, SablonIcerik & { name: string }>> {
  const rows = await all<{ date: string; name: string; content: string }>(
    "SELECT date, name, content FROM day_template_days WHERE user_id = @me AND date >= ? AND date <= ? ORDER BY date",
    [ymd(addDays(new Date(fromMs), -1)), ymd(new Date(toMs))],
  );
  return new Map(rows.map((r) => [r.date, { name: r.name, ...parse(r.content) }]));
}
