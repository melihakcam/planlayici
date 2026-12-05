export type ServiceId = "gmail" | "drive" | "notion" | "clickup" | "slack";

/** Bir servisten gelen tek öğe. kind=inbox → gelen kutusu, kind=task → görev. */
export type ConnectorItem = {
  externalId: string;
  kind: "inbox" | "task";
  title: string;
  url: string;
  due?: string | null;
  /** Kaynakta kapandı mı (yalnızca görevlerde anlamlı) */
  done?: boolean;
  /** Daha önce alınmış öğe değiştiyse yerel kaydı güncelle (başlık, tarih, bitti) */
  syncUpdates?: boolean;
};

export type ConnectorCtx = {
  userId: string;
  creds: Record<string, string>;
  config: Record<string, string>;
  /** Son başarılı eşitlemeden kalan imleç (servise özgü) */
  since: string | null;
  /** Verilen dış kimliklerden hangileri zaten alınmış */
  known: (ids: string[]) => Promise<Set<string>>;
  /** Yenilenen kimlik bilgilerini (ör. erişim anahtarı) şifreli kaydeder */
  saveCreds: (creds: Record<string, string>) => Promise<void>;
  /** Zaman aşımında iptal edilir (bağlayıcı isteklerine verilebilir) */
  signal?: AbortSignal;
};

export type FetchResult = { items: ConnectorItem[]; cursor: string | null };

/** Eşitlemede yerel olarak yeni oluşturulan öğe; bildirim gruplaması bunu kullanır. */
export type ImportedItem = Pick<ConnectorItem, "kind" | "title" | "done">;

/** Aynı eşitlemede bir servisten gelen yeni öğeler. */
export type ImportBatch = { service: ServiceId; created: ImportedItem[] };

export interface Connector {
  id: ServiceId;
  name: string;
  fetchNew(ctx: ConnectorCtx): Promise<FetchResult>;
}

export class ConnectorError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

export const MAX_ITEMS = 50;
export const SYNC_EVERY_MS = 15 * 60_000;
