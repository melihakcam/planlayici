/** Dört ana bölüm ve eski sayfaların hangi bölümün sekmesi olduğu. Eski adresler aynen çalışır. */
export type BolumId = "bugun" | "takvim" | "gorevler" | "ben";

/** `sekmeGoster: false` olan bölümde sekme çubuğu çizilmez; sekmeler yalnızca adresin bölümünü bulmaya yarar. */
export const BOLUMLER: { id: BolumId; ad: string; yol: string; sekmeler: { yol: string; ad: string }[]; yollar?: string[]; sekmeGoster?: boolean }[] = [
  {
    id: "bugun",
    ad: "Bugün",
    yol: "/",
    sekmeGoster: false,
    sekmeler: [
      { yol: "/", ad: "Bugün" },
      { yol: "/planla", ad: "Planla" },
      { yol: "/odak", ad: "Odak" },
    ],
  },
  { id: "takvim", ad: "Takvim", yol: "/takvim", sekmeler: [] },
  {
    id: "gorevler",
    ad: "Görevler",
    yol: "/gorevler",
    sekmeler: [
      { yol: "/gorevler", ad: "Listeler" },
      { yol: "/projeler", ad: "Projeler" },
      { yol: "/gelen-kutusu", ad: "Gelen kutusu" },
    ],
  },
  {
    id: "ben",
    ad: "Ben",
    yol: "/ben",
    // Ben sayfasındaki liste yeterli; üstte ayrıca sekme gösterilmez. Eski adresler yine Ben'e bağlı kalır.
    sekmeler: [],
    yollar: ["/istatistik", "/aliskanliklar", "/haftalik", "/programim", "/ders-programi", "/baglantilar", "/ayarlar"],
  },
];

export function bolumu(path: string): (typeof BOLUMLER)[number] {
  const ayni = (y: string) => (y === "/" ? path === "/" : path === y || path.startsWith(`${y}/`));
  return BOLUMLER.find((b) => ayni(b.yol) || b.sekmeler.some((s) => ayni(s.yol)) || b.yollar?.some(ayni)) ?? BOLUMLER[0];
}
