import type { ConnectorItem } from "./types";

export type KnownMap = Map<string, string | null>; // dış kimlik → yerel kayıt kimliği

/**
 * Gelen öğeleri yeni / mevcut olarak ayırır. Aynı dış kimlik bir kez sayılır; en çok `limit` yeni öğe alınır.
 * Mevcut öğe yalnızca syncUpdates açıksa ve yerel kaydı varsa güncelleme listesine girer.
 */
export function planItems(items: ConnectorItem[], known: KnownMap, limit: number) {
  const seen = new Set<string>();
  const create: ConnectorItem[] = [];
  const update: { item: ConnectorItem; localId: string }[] = [];
  for (const it of items) {
    if (!it.externalId || seen.has(it.externalId)) continue;
    seen.add(it.externalId);
    if (known.has(it.externalId)) {
      const localId = known.get(it.externalId);
      if (it.syncUpdates && localId) update.push({ item: it, localId });
    } else if (create.length < limit) {
      create.push(it);
    }
  }
  return { create, update };
}
