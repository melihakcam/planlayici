import { all, get, nowIso, run, uid } from "./db";

export type InboxItem = {
  id: string;
  text: string;
  source: string;
  created_at: string;
  processed_at: string | null;
  /** Kaynağa geri bağlantı (Bağlantılar'dan gelen öğelerde) */
  url?: string | null;
};

const SOURCES = ["yakala", "paylas", "kisayol"];

/** İşlenmemiş öğeler, en yeni üstte. */
export function listInbox(): Promise<InboxItem[]> {
  return all<InboxItem>(
    "SELECT id, text, source, created_at, processed_at, url FROM inbox_items WHERE user_id = @me AND processed_at IS NULL ORDER BY created_at DESC LIMIT 200",
  );
}

export async function addInbox(input: { id?: string; text?: string; source?: string; created_at?: string }): Promise<InboxItem> {
  const text = (input.text ?? "").trim().slice(0, 2000);
  if (!text) throw new Error("Metin boş");
  // İstemci kimliği verirse yeniden gönderim (çevrimdışı kuyruk) çift kayıt oluşturmaz.
  const id = input.id && /^[\w-]{8,64}$/.test(input.id) ? input.id : uid();
  const source = SOURCES.includes(input.source ?? "") ? input.source! : "yakala";
  const created = input.created_at && !Number.isNaN(Date.parse(input.created_at)) ? new Date(input.created_at).toISOString() : nowIso();
  const insert = (rowId: string) =>
    run(
      "INSERT INTO inbox_items (id, user_id, text, source, created_at) VALUES (@id, @me, @text, @source, @created) ON CONFLICT (id) DO NOTHING",
      { id: rowId, text, source, created },
    );
  const find = (rowId: string) =>
    get<InboxItem>("SELECT id, text, source, created_at, processed_at FROM inbox_items WHERE id = ? AND user_id = @me", [rowId]);
  await insert(id);
  const mine = await find(id);
  if (mine) return mine;
  // Kimlik başka bir kullanıcının kaydıyla çakıştı: yeni kimlikle kaydet.
  const fresh = uid();
  await insert(fresh);
  return (await find(fresh))!;
}

/** Öğeyi işlenmiş say (göreve çevrildi ya da arşivlendi). */
export async function processInbox(id: string) {
  const r = await run("UPDATE inbox_items SET processed_at = ? WHERE id = ? AND user_id = @me AND processed_at IS NULL", [nowIso(), id]);
  return r.changes;
}
