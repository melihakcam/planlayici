import { googleAccess } from "./googleauth.ts";
import { ConnectorError, MAX_ITEMS, type Connector, type ConnectorItem } from "./types.ts";
import { clean, getJson } from "./util.ts";

export const DEFAULT_LABEL = "Planlayıcı";

type Header = { name: string; value: string };
export type GmailMessage = { id: string; snippet?: string; payload?: { headers?: Header[] } };

const header = (m: GmailMessage, name: string) => m.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? "";

/** "Ayşe Yılmaz <ayse@x.com>" → "Ayşe Yılmaz"; ad yoksa adres. */
export function senderName(from: string): string {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return clean(m ? m[1] || m[2] : from, 80);
}

/** Posta yalnızca konu + gönderen + bağlantı olarak alınır; gövde saklanmaz. */
export function mapGmailMessage(m: GmailMessage): ConnectorItem {
  const subject = clean(header(m, "subject"), 200) || "(konu yok)";
  const sender = senderName(header(m, "from"));
  return {
    externalId: m.id,
    kind: "inbox",
    title: sender ? `${subject} — ${sender}` : subject,
    url: `https://mail.google.com/mail/u/0/#inbox/${encodeURIComponent(m.id)}`,
  };
}

/** Etiket adı arama ifadesine güvenle konur. */
export function gmailQuery(label: string): string {
  const safe = clean(label, 50).replace(/["\\]/g, "") || DEFAULT_LABEL;
  return `(is:starred OR label:"${safe}") newer_than:14d`;
}

export const gmail: Connector = {
  id: "gmail",
  name: "Gmail",
  async fetchNew(ctx) {
    const token = await googleAccess(ctx);
    const auth = { headers: { Authorization: `Bearer ${token}` } };
    const base = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
    const list = await getJson<{ messages?: { id: string }[] }>(
      `${base}?${new URLSearchParams({ q: gmailQuery(ctx.config.label || DEFAULT_LABEL), maxResults: String(MAX_ITEMS) })}`,
      auth,
    );
    const ids = (list.messages ?? []).map((m) => m.id);
    const known = await ctx.known(ids);
    const fresh = ids.filter((id) => !known.has(id));
    const items: ConnectorItem[] = [];
    for (let i = 0; i < fresh.length; i += 10) {
      const chunk = fresh.slice(i, i + 10);
      const msgs = await Promise.all(
        chunk.map((id) =>
          getJson<GmailMessage>(`${base}/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From`, auth).catch((e) => {
            if (e instanceof ConnectorError && e.status === 404) return null;
            throw e;
          }),
        ),
      );
      for (const m of msgs) if (m) items.push(mapGmailMessage(m));
    }
    return { items, cursor: null };
  },
};
