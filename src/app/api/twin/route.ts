import { body, json, route } from "@/lib/http";
import { getSettings, saveSettings } from "@/lib/settings";
import { getTwin } from "@/lib/twin";

export const dynamic = "force-dynamic";

export const GET = route(async () => json(await getTwin()));

/** { key, value } → dijital ikiz maddesini elle düzelt; null değer düzeltmeyi siler. */
export const PUT = route(async (req) => {
  const b = await body<{ key?: string; value?: string | number | null }>(req);
  const key = typeof b.key === "string" ? b.key : "";
  if (!/^[a-zA-Z0-9:_-]{1,80}$/.test(key)) throw new Error("Geçersiz profil maddesi");
  const settings = await getSettings();
  const twin = { ...settings.twin };
  if (b.value === null || b.value === "") delete twin[key];
  else twin[key] = typeof b.value === "number" ? b.value : String(b.value).slice(0, 120);
  // Verimli saat iki uçtan oluşur: biri değişince öteki de sabitlenir, silinince ikisi birden öğrenilene döner.
  if (key === "bestStart" || key === "bestEnd") {
    const other = key === "bestStart" ? "bestEnd" : "bestStart";
    if (!(key in twin)) delete twin[other];
    else if (!(other in twin)) {
      const best = (await getTwin()).profile.best;
      const hour = Number(twin[key]);
      twin[other] = key === "bestStart" ? (best?.endHour ?? (hour + 2) % 24) : (best?.startHour ?? (hour + 22) % 24);
    }
  }
  await saveSettings({ twin });
  return json(await getTwin());
});
