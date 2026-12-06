/** Hızlı ekleme: yazılan metinden "ne anladım" önizlemesi. Saf işlevler; tarayıcıda her tuşta çalışır. */
import { HAZIRLIK_VARSAYILAN_DK, type SonTarihTuru } from "./engine/geriye.ts";
import { suggestFromLink, type LinkInfo } from "./oneri";
import { parseTask } from "./parse";

export type Anlasilan = {
  hedef: "etkinlik" | "gorev";
  kind: SonTarihTuru | null;
  title: string;
  date: string | null;
  time: string | null;
  duration: number;
  priority: number | null;
  project: string | null;
  assignee: string | null;
  repeat: "daily" | "weekly" | "monthly" | null;
  url: string | null;
  /** Metinde anlaşılan kısımlar (son hariç) */
  vurgular: { bas: number; son: number }[];
};

const SON_TARIH = /(son\s+başvuru(\s+tarihi)?|son\s+gün(ü)?|son\s+teslim(\s+tarihi)?|son\s+tarih(i)?|deadline)\s*:?/giu;
const SINAV = /(^|[^\p{L}])(sınav|vize|final|quiz)/iu;
const TESLIM = /(^|[^\p{L}])(ödev|teslim)/iu;
const BASVURU = /(^|[^\p{L}])(başvuru|yarışma)/iu;

export function anla(text: string, info: LinkInfo | null = null, now = new Date()): Anlasilan {
  const url = /https?:\/\/[^\s<>"']+/i.exec(text)?.[0] ?? null;
  const yazi = (url ? text.replace(url, " ") : text).trim();
  const p = parseTask(yazi, now);
  const link = info ? suggestFromLink(info) : null;
  const date = p.due ?? link?.date ?? null;
  const time = p.time ?? link?.time ?? null;

  const sonTarih = yazi.search(SON_TARIH) >= 0 || (!p.due && info?.dates[0]?.kind === "sonGun");
  let kind: SonTarihTuru | null = null;
  if (date) {
    if (SINAV.test(yazi)) kind = "sinav";
    else if (TESLIM.test(yazi)) kind = "teslim";
    else if (sonTarih || BASVURU.test(yazi)) kind = "basvuru";
  }

  const temiz = (yazi ? p.title : "").replace(SON_TARIH, " ").replace(/\s+/g, " ").trim();
  const title = temiz || link?.title || info?.ogTitle || info?.title || url || "";
  const hedef = time && !kind ? "etkinlik" : "gorev";
  const duration = p.duration ?? (kind ? HAZIRLIK_VARSAYILAN_DK : (link?.durationMin ?? (hedef === "etkinlik" ? 60 : 30)));

  // Başlıkta kalmayan sözcükler anlaşılmış demektir.
  const kalan = temiz.toLocaleLowerCase("tr").split(" ");
  const vurgular: { bas: number; son: number }[] = [];
  for (const m of text.matchAll(/\S+/g)) {
    const bas = m.index!;
    const son = bas + m[0].length;
    if (url && m[0].includes(url)) continue;
    const i = kalan.indexOf(m[0].toLocaleLowerCase("tr").replace(/^[,;:.-]+|[,;:.-]+$/g, ""));
    if (i >= 0) {
      kalan.splice(i, 1);
      continue;
    }
    const onceki = vurgular.at(-1);
    if (onceki && bas - onceki.son <= 1) onceki.son = son;
    else vurgular.push({ bas, son });
  }

  return { hedef, kind, title, date, time, duration, priority: p.priority, project: p.project, assignee: p.assignee, repeat: p.repeat, url, vurgular };
}
