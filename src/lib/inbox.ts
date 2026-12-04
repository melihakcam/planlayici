import { all, get, nowIso, run, uid } from "./db";
import { fetchLinkInfo, firstUrl } from "./linkinfo";
import { composeShare, type LinkInfo } from "./oneri";

export type InboxItem = {
  id: string;
  text: string;
  source: string;
  created_at: string;
  processed_at: string | null;
  url: string | null;
  /** Bağlantının sunucuda okunan başlığı, tarihleri ve türü (yoksa null) */
  info: LinkInfo | null;
};

type Row = Omit<InboxItem, "info"> & { info: string | null };

const SOURCES = ["yakala", "paylas", "kisayol", "eklenti"];
const COLS = "id, text, source, created_at, processed_at, url, info";

const toItem = (r: Row): InboxItem => {
  let info: LinkInfo | null = null;
  try {
    info = r.info ? (JSON.parse(r.info) as LinkInfo) : null;
  } catch {}
  return { ...r, info };
};

/** İşlenmemiş öğeler, en yeni üstte. */
export async function listInbox(): Promise<InboxItem[]> {
  const rows = await all<Row>(`SELECT ${COLS} FROM inbox_items WHERE user_id = @me AND processed_at IS NULL ORDER BY created_at DESC LIMIT 200`);
  return rows.map(toItem);
}

export async function addInbox(input: {
  id?: string;
  text?: string;
  title?: string;
  url?: string;
  selection?: string;
  source?: string;
  created_at?: string;
}): Promise<InboxItem> {
  const shared = composeShare({ title: input.title, text: input.selection || input.text, url: input.url });
  const text = shared.text.trim().slice(0, 2000);
  if (!text) throw new Error("Metin boş");
  // Bağlantı ayrıca verilmediyse metindeki ilk bağlantı kullanılır (WhatsApp metin paylaşımları).
  let url = shared.url ?? firstUrl(text);
  if (url && url.length > 1000) url = null;
  // İstemci kimliği verirse yeniden gönderim (çevrimdışı kuyruk) çift kayıt oluşturmaz.
  const id = input.id && /^[\w-]{8,64}$/.test(input.id) ? input.id : uid();
  const source = SOURCES.includes(input.source ?? "") ? input.source! : "yakala";
  const created = input.created_at && !Number.isNaN(Date.parse(input.created_at)) ? new Date(input.created_at).toISOString() : nowIso();
  // Bağlantı yalnızca yeni kayıt için okunur (yeniden gönderimde ağ isteği tekrarlanmaz).
  let info: string | null = null;
  let infoReady = false;
  const insert = async (rowId: string) => {
    if (!infoReady && url) {
      const li = await fetchLinkInfo(url);
      info = li ? JSON.stringify(li) : null;
      infoReady = true;
    }
    return run(
      "INSERT INTO inbox_items (id, user_id, text, source, created_at, url, info) VALUES (@id, @me, @text, @source, @created, @url, @info) ON CONFLICT (id) DO NOTHING",
      { id: rowId, text, source, created, url, info },
    );
  };
  const find = async (rowId: string) => {
    const r = await get<Row>(`SELECT ${COLS} FROM inbox_items WHERE id = ? AND user_id = @me`, [rowId]);
    return r ? toItem(r) : undefined;
  };
  // Aynı kimlik bizde zaten varsa (yeniden gönderim) ağa gitmeden mevcut kaydı döndür.
  const existing = await find(id);
  if (existing) return existing;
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
