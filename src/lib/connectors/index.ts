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
export const SERVICE_INFO: Record<ServiceId, { name: string; imports: string; auth: "google" | "token"; setup: string }> = {
  gmail: {
    name: "Gmail",
    imports: "Yıldızlı ya da “Planlayıcı” etiketli postalar gelen kutusuna düşer (yalnızca konu, gönderen ve bağlantı).",
    auth: "google",
    setup: "Google izin ekranı açılır; yalnızca posta okuma izni istenir. Bir postayı yıldızla ya da etiket adıyla işaretle, 15 dakika içinde gelen kutuna düşer.",
  },
  drive: {
    name: "Google Drive",
    imports: "Seninle yeni paylaşılan dosyalar gelen kutusuna düşer (dosya adı ve bağlantı).",
    auth: "google",
    setup: "Google izin ekranı açılır; yalnızca dosya adlarını ve bağlantılarını görme izni istenir (içerik okunmaz).",
  },
  notion: {
    name: "Notion",
    imports: "Seçtiğin veritabanında oluşturulan ya da düzenlenen sayfalar görev olur (başlık, tarih, bağlantı).",
    auth: "token",
    setup:
      "1) notion.so/profile/integrations adresinde yeni bir “internal integration” oluştur ve gizli anahtarı kopyala. 2) Veritabanı sayfasında ••• → Bağlantılar → entegrasyonunu ekle (paylaşmazsan Notion hiçbir şey göstermez). 3) Veritabanı bağlantısını yapıştır.",
  },
  clickup: {
    name: "ClickUp",
    imports: "Sana atanan açık işler görev olur; ClickUp'ta kapanınca burada da biter, başlık ve tarih güncellenir.",
    auth: "token",
    setup: "ClickUp → profil resmi → Settings → ClickUp API → Create token (süre olarak en uzun/süresiz seç) → anahtarı kopyala.",
  },
  slack: {
    name: "Slack",
    imports: "Kaydettiğin (Saved items) mesajlar gelen kutusuna düşer. Bu özellik anahtarına kapalıysa :pushpin: ile işaretlediğin mesajlar alınır.",
    auth: "token",
    setup:
      "api.slack.com/apps → Create New App → Paste a manifest. User izinleri: stars:read ve reactions:read. Install to Workspace, ardından User OAuth Token (xoxp-) kopyala.",
  },
};
