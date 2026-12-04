import { MAX_ITEMS, ConnectorError, type Connector, type ConnectorItem } from "./types.ts";
import { clean, getJson, maxIso } from "./util.ts";

type Prop = { type: string; title?: { plain_text: string }[]; date?: { start?: string } | null };
export type NotionPage = { id: string; url?: string; archived?: boolean; last_edited_time?: string; properties?: Record<string, Prop> };

/** Veritabanı kimliği ya da adresinden 32 haneli kimliği çıkarır. */
export function parseDatabaseId(input: string): string | null {
  const m = input.replace(/-/g, "").match(/[0-9a-f]{32}/i);
  return m ? m[0].toLowerCase() : null;
}

export function mapNotionPage(p: NotionPage): ConnectorItem | null {
  if (p.archived) return null;
  const props = Object.values(p.properties ?? {});
  const title = clean(props.find((x) => x.type === "title")?.title?.map((t) => t.plain_text).join(""), 200) || "(adsız sayfa)";
  const due = props.find((x) => x.type === "date" && x.date?.start)?.date?.start?.slice(0, 10) ?? null;
  return { externalId: p.id, kind: "task", title, url: p.url || `https://www.notion.so/${p.id.replace(/-/g, "")}`, due };
}

export const notion: Connector = {
  id: "notion",
  name: "Notion",
  async fetchNew(ctx) {
    const db = parseDatabaseId(ctx.config.databaseId || "");
    if (!db) throw new ConnectorError("Veritabanı kimliği geçersiz");
    const body: Record<string, unknown> = { page_size: MAX_ITEMS };
    if (ctx.since) {
      body.filter = { timestamp: "last_edited_time", last_edited_time: { on_or_after: ctx.since } };
      body.sorts = [{ timestamp: "last_edited_time", direction: "ascending" }];
    } else {
      body.sorts = [{ timestamp: "last_edited_time", direction: "descending" }];
    }
    const res = await getJson<{ results?: NotionPage[] }>(`https://api.notion.com/v1/databases/${db}/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${ctx.creds.token}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const pages = res.results ?? [];
    const cursor = pages.reduce<string | null>((m, p) => maxIso(m, p.last_edited_time ?? null), ctx.since);
    return { items: pages.map(mapNotionPage).filter((x): x is ConnectorItem => !!x), cursor };
  },
};
