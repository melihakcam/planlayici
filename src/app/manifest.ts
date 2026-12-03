import type { MetadataRoute } from "next";

/** Telefona "ana ekrana ekle" ile uygulama gibi kurulum (PWA) */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Planlayıcı",
    short_name: "Planlayıcı",
    description: "Günün planı, odak ve projeler tek yerde",
    lang: "tr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f8fafc",
    theme_color: "#7c3aed",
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
      { name: "Not ekle", short_name: "Not ekle", url: "/?yakala=1" },
      { name: "Gelen kutusu", url: "/gelen-kutusu" },
      { name: "Planla", url: "/planla" },
      { name: "Odak", url: "/odak" },
      { name: "Görevler", url: "/gorevler" },
    ],
  };
}
