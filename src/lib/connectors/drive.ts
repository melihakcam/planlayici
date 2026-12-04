import { googleAccess } from "./googleauth.ts";
import { MAX_ITEMS, type Connector, type ConnectorItem } from "./types.ts";
import { clean, getJson, maxIso } from "./util.ts";

export type DriveFile = { id: string; name?: string; webViewLink?: string; modifiedTime?: string; owners?: { displayName?: string }[] };

export function mapDriveFile(f: DriveFile): ConnectorItem {
  const owner = clean(f.owners?.[0]?.displayName, 60);
  const name = clean(f.name, 200) || "(adsız dosya)";
  return {
    externalId: f.id,
    kind: "inbox",
    title: owner ? `${name} — ${owner} seninle paylaştı` : name,
    url: f.webViewLink || `https://drive.google.com/open?id=${encodeURIComponent(f.id)}`,
  };
}

export const drive: Connector = {
  id: "drive",
  name: "Google Drive",
  async fetchNew(ctx) {
    const token = await googleAccess(ctx);
    // İlk eşitlemede yalnızca son 7 günün dosyaları gelir; sonra imlecin ötesindekiler.
    const since = ctx.since || new Date(Date.now() - 7 * 864e5).toISOString();
    const params = new URLSearchParams({
      q: `sharedWithMe = true and trashed = false and modifiedTime > '${since}'`,
      orderBy: "modifiedTime",
      pageSize: String(MAX_ITEMS),
      fields: "files(id,name,webViewLink,modifiedTime,owners(displayName))",
    });
    const res = await getJson<{ files?: DriveFile[] }>(`https://www.googleapis.com/drive/v3/files?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const files = res.files ?? [];
    const cursor = files.reduce<string | null>((m, f) => maxIso(m, f.modifiedTime ?? null), ctx.since);
    return { items: files.map(mapDriveFile), cursor };
  },
};
