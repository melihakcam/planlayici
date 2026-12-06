import type { MetadataRoute } from "next";
import { cookies } from "next/headers";
import { themeOf } from "@/lib/tema";

/** Telefona "ana ekrana ekle" ile uygulama gibi kurulum (PWA) */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  // Seçili tema çerezden okunur: kurulu uygulamanın üst çubuğu temayı izler
  const t = themeOf((await cookies()).get("palette")?.value);
  return {
    name: "Planlayıcı",
    short_name: "Planlayıcı",
    description: "Günün planı, odak ve projeler tek yerde",
    lang: "tr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: t.bg[0],
    theme_color: t.meta,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    share_target: {
      action: "/paylas",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
    shortcuts: [
      {
        name: "Hızlı ekle",
        short_name: "Hızlı ekle",
        url: "/?ekle=1",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Takvime ekle",
        short_name: "Takvime ekle",
        url: "/?ekle=etkinlik",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Gelen kutusu",
        short_name: "Gelen kutusu",
        url: "/gelen-kutusu",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
