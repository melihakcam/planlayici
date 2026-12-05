import type { ImportBatch } from "./types";

export type ConnectorNotifyPrefs = {
  clickupNew: boolean;
  inboxNew: boolean;
};

export type ConnectorMessage = {
  title: string;
  body: string;
  url: string;
  tag: string;
};

const SOURCE_LABEL: Record<string, string> = { gmail: "Gmail", slack: "Slack" };
const SOURCE_ORDER = ["Gmail", "Slack"];

/**
 * Bağlantı eşitlemesinde yeni gelen öğeleri bildirimlere çevirir.
 * ClickUp işleri tek bildirimde, Gmail/Slack gelen kutusu öğeleri kaynaklarıyla birlikte tek bildirimde toplanır.
 */
export function buildConnectorNotifications(batches: ImportBatch[], prefs: ConnectorNotifyPrefs): ConnectorMessage[] {
  const clickup: string[] = [];
  let inbox = 0;
  const sources = new Set<string>();

  for (const batch of batches) {
    if (batch.service === "clickup") {
      for (const it of batch.created) if (it.kind === "task" && !it.done) clickup.push(it.title);
      continue;
    }
    if (batch.service !== "gmail" && batch.service !== "slack") continue;
    const count = batch.created.filter((it) => it.kind === "inbox").length;
    if (!count) continue;
    inbox += count;
    sources.add(SOURCE_LABEL[batch.service]);
  }

  const out: ConnectorMessage[] = [];
  if (prefs.clickupNew && clickup.length) {
    out.push(
      clickup.length === 1
        ? { title: `ClickUp'tan yeni iş: ${clickup[0]}`, body: "Görevler'e eklendi.", url: "/gorevler", tag: "clickup" }
        : { title: `ClickUp'tan ${clickup.length} yeni iş`, body: "Görevler'e eklendi.", url: "/gorevler", tag: "clickup" },
    );
  }
  if (prefs.inboxNew && inbox) {
    const names = SOURCE_ORDER.filter((s) => sources.has(s));
    out.push({
      title: `Gelen kutusunda ${inbox} yeni öğe (${names.join(", ")})`,
      body: "Dokunup göreve ya da takvime ekle.",
      url: "/gelen-kutusu",
      tag: "inbox-new",
    });
  }
  return out;
}
