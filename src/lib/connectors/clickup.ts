import { MAX_ITEMS, ConnectorError, type Connector, type ConnectorItem } from "./types.ts";
import { clean, getJson, msToYmd } from "./util.ts";

export type ClickUpTask = {
  id: string;
  name?: string;
  url?: string;
  due_date?: string | null;
  date_updated?: string;
  status?: { status?: string; type?: string };
};

export function mapClickUpTask(t: ClickUpTask): ConnectorItem {
  const dueMs = Number(t.due_date);
  const type = (t.status?.type || "").toLowerCase();
  return {
    externalId: t.id,
    kind: "task",
    title: clean(t.name, 200) || "(adsız iş)",
    url: t.url || `https://app.clickup.com/t/${t.id}`,
    due: t.due_date && Number.isFinite(dueMs) ? msToYmd(dueMs) : null,
    done: type === "closed" || type === "done",
    syncUpdates: true,
  };
}

export const clickup: Connector = {
  id: "clickup",
  name: "ClickUp",
  async fetchNew(ctx) {
    const h = { headers: { Authorization: ctx.creds.token } };
    const base = "https://api.clickup.com/api/v2";
    const me = await getJson<{ user?: { id: number } }>(`${base}/user`, h);
    if (!me.user?.id) throw new ConnectorError("ClickUp kullanıcısı bulunamadı");
    const teams = await getJson<{ teams?: { id: string }[] }>(`${base}/team`, h);
    const items: ConnectorItem[] = [];
    let cursor = ctx.since;
    for (const team of (teams.teams ?? []).slice(0, 3)) {
      const q = new URLSearchParams({ "assignees[]": String(me.user.id), subtasks: "true", order_by: "updated", reverse: "true" });
      // İlk eşitlemede yalnızca açık işler; sonra kapananlar da gelir ki yerelde bitmiş sayılsın.
      if (ctx.since) {
        q.set("include_closed", "true");
        q.set("date_updated_gt", ctx.since);
      }
      const res = await getJson<{ tasks?: ClickUpTask[] }>(`${base}/team/${encodeURIComponent(team.id)}/task?${q}`, h);
      for (const t of (res.tasks ?? []).slice(0, MAX_ITEMS)) {
        items.push(mapClickUpTask(t));
        if (Number(t.date_updated) > Number(cursor || 0)) cursor = t.date_updated!;
      }
    }
    return { items: items.slice(0, MAX_ITEMS), cursor };
  },
};
