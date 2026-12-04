import { clickup } from "./clickup";
import { drive } from "./drive";
import { gmail } from "./gmail";
import { notion } from "./notion";
import { slackConnector } from "./slack";
import type { Connector, ServiceId } from "./types";

export const CONNECTORS: Record<ServiceId, Connector> = { gmail, drive, notion, clickup, slack: slackConnector };
export const SERVICE_IDS = Object.keys(CONNECTORS) as ServiceId[];
export const isService = (s: string): s is ServiceId => (SERVICE_IDS as string[]).includes(s);

/** Arayüzde görünen servis bilgisi. */
export const SERVICE_INFO: Record<ServiceId, { name: string; imports: string; auth: "google" | "token" }> = {
  gmail: { name: "Gmail", imports: "Yıldızlı ya da “Planlayıcı” etiketli postalar gelen kutusuna düşer (yalnızca konu, gönderen ve bağlantı).", auth: "google" },
  drive: { name: "Google Drive", imports: "Seninle yeni paylaşılan dosyalar gelen kutusuna düşer (dosya adı ve bağlantı).", auth: "google" },
  notion: { name: "Notion", imports: "Seçtiğin veritabanında oluşturulan ya da düzenlenen sayfalar görev olur (başlık, tarih, bağlantı).", auth: "token" },
  clickup: { name: "ClickUp", imports: "Sana atanan açık işler görev olur; ClickUp'ta kapanınca burada da biter, başlık ve tarih güncellenir.", auth: "token" },
  slack: { name: "Slack", imports: "Kaydettiğin (Saved items) mesajlar gelen kutusuna düşer. Bu özellik anahtarına kapalıysa :pushpin: ile işaretlediğin mesajlar alınır.", auth: "token" },
};
