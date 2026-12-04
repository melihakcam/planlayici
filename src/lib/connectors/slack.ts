import { ConnectorError, MAX_ITEMS, type Connector, type ConnectorItem } from "./types.ts";
import { clean, getJson } from "./util.ts";

export type SlackMessage = { ts?: string; text?: string; permalink?: string; reactions?: { name: string; users?: string[] }[] };
export type SlackStarItem = { type?: string; channel?: string; message?: SlackMessage };
export type SlackReactionItem = { type?: string; channel?: string; message?: SlackMessage };

/** <https://x|etiket> → etiket, <@U1> → @kişi, &amp; → & */
export function slackText(s: string | undefined): string {
  return clean(
    (s ?? "")
      .replace(/<(?:https?:[^|>]+)\|([^>]+)>/g, "$1")
      .replace(/<(https?:[^>]+)>/g, "$1")
      .replace(/<@[A-Z0-9]+(?:\|([^>]+))?>/g, (_, n) => (n ? `@${n}` : "@kişi"))
      .replace(/<#[A-Z0-9]+\|([^>]+)>/g, "#$1")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&"),
    300,
  );
}

function mapMessage(channel: string | undefined, m: SlackMessage | undefined): ConnectorItem | null {
  if (!channel || !m?.ts || !m.permalink) return null;
  return { externalId: `${channel}:${m.ts}`, kind: "inbox", title: slackText(m.text) || "(metinsiz mesaj)", url: m.permalink };
}

/** stars.list (Kaydedilenler) yanıtı → öğeler; yalnızca mesaj türü. */
export const mapSlackStars = (items: SlackStarItem[]) =>
  items.filter((i) => i.type === "message").map((i) => mapMessage(i.channel, i.message)).filter((x): x is ConnectorItem => !!x);

/** reactions.list yanıtı → :pushpin: ile işaretlenen mesajlar. */
export const mapSlackPins = (items: SlackReactionItem[], emoji = "pushpin") =>
  items
    .filter((i) => i.type === "message" && i.message?.reactions?.some((r) => r.name === emoji))
    .map((i) => mapMessage(i.channel, i.message))
    .filter((x): x is ConnectorItem => !!x);

// Kaydedilenler API'si belirteç ya da uygulama türüne göre kapalı olabilir; bu durumda raptiye tepkisine düşülür.
const FALLBACK_ERRORS = new Set(["method_deprecated", "not_allowed_token_type", "missing_scope", "invalid_auth_for_method", "unknown_method", "access_denied"]);

async function slack<T>(method: string, token: string, params: Record<string, string>) {
  const res = await getJson<{ ok: boolean; error?: string } & T>(`https://slack.com/api/${method}?${new URLSearchParams(params)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new ConnectorError(res.error || "slack_hata", 0);
  return res;
}

export const slackConnector: Connector = {
  id: "slack",
  name: "Slack",
  async fetchNew(ctx) {
    const token = ctx.creds.token;
    try {
      const r = await slack<{ items?: SlackStarItem[] }>("stars.list", token, { count: String(MAX_ITEMS) });
      return { items: mapSlackStars(r.items ?? []), cursor: null };
    } catch (e) {
      const code = (e as Error).message;
      if (code === "invalid_auth" || code === "token_revoked" || code === "account_inactive") throw new ConnectorError("Slack anahtarı geçersiz, yeniden bağlanın", 401);
      if (!FALLBACK_ERRORS.has(code)) throw e instanceof ConnectorError && e.status ? e : new ConnectorError(`Slack: ${code}`);
    }
    try {
      const r = await slack<{ items?: SlackReactionItem[] }>("reactions.list", token, { count: String(MAX_ITEMS), full: "true" });
      return { items: mapSlackPins(r.items ?? []), cursor: null };
    } catch (e) {
      const code = (e as Error).message;
      throw new ConnectorError(code === "missing_scope" ? "Slack anahtarında stars:read ya da reactions:read izni yok" : `Slack: ${code}`);
    }
  },
};
