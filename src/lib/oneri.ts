import { parseTask } from "./parse";

// Gelen kutusu önerisi: paylaşılan link bilgisinden ya da düz metinden hazır görev / etkinlik önerisi.
// Hiçbir şey kendiliğinden eklenmez; öneriyi kullanıcı tek dokunuşla onaylar.

export type LinkKind = "form" | "etkinlik" | "event" | "ics" | "sayfa";

export type DateHit = {
  date: string; // YYYY-MM-DD
  time: string | null; // HH:MM
  kind: "sonGun" | "etkinlik" | "diger";
  raw: string;
};

export type LinkInfo = {
  url: string;
  host: string;
  title: string;
  ogTitle: string;
  ogDescription: string;
  kind: LinkKind;
  /** Bilinen site adı (Google Forms, Eventbrite…) */
  site: string | null;
  dates: DateHit[];
  icsUrl: string | null;
};

export type Suggestion = {
  kind: "gorev" | "etkinlik";
  title: string;
  /** YYYY-MM-DD */
  date: string | null;
  /** HH:MM */
  time: string | null;
  durationMin: number | null;
  /** Ekranda gösterilen tek satır: "Görev: Anketi doldur · son gün 12 Ara" */
  label: string;
  from: "link" | "metin";
};

const MONTH_SHORT = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

export function shortDate(ymd: string) {
  const [, m, d] = ymd.split("-").map(Number);
  return `${d} ${MONTH_SHORT[m - 1]}`;
}

const EVENT_WORDS = /(toplantı|toplanti|randevu|etkinlik|buluşma|bulusma|görüşme|gorusme|mülakat|mulakat|konser|maç|mac|sınav|sinav|seminer|webinar|workshop|meeting|call|dinner|yemek|kahve|doğum günü)/i;

/** Başlıktan site adı eklerini ("… - Google Forms") ayıklar. */
function tidyTitle(t: string) {
  return t.replace(/\s*[-|–—·]\s*(google\s*forms?|typeform|microsoft\s*forms?|eventbrite|meetup|luma|lu\.ma)\s*$/i, "").trim();
}

function label(kind: "gorev" | "etkinlik", title: string, date: string | null, time: string | null, deadline: boolean) {
  if (kind === "etkinlik") return `Etkinlik: ${title}${date ? ` · ${shortDate(date)}${time ? ` ${time}` : ""}` : ""}`;
  return `Görev: ${title}${date ? ` · ${deadline ? "son gün " : ""}${shortDate(date)}${time ? ` ${time}` : ""}` : ""}`;
}

/** Bağlantı bilgisinden öneri. Tarih yoksa yalnızca form bağlantılarına görev önerilir. */
export function suggestFromLink(info: LinkInfo): Suggestion | null {
  const raw = tidyTitle(info.ogTitle || info.title) || info.host;
  const hit = info.dates[0];
  const isForm = info.kind === "form";
  const isEvent = info.kind === "etkinlik" || info.kind === "event" || info.kind === "ics";
  if (!hit) {
    if (!isForm) return null;
    const title = `Formu doldur: ${raw}`;
    return { kind: "gorev", title, date: null, time: null, durationMin: 15, label: label("gorev", title, null, null, false), from: "link" };
  }
  const deadline = hit.kind === "sonGun";
  const asEvent = !deadline && (isEvent || Boolean(hit.time));
  if (asEvent) {
    return { kind: "etkinlik", title: raw, date: hit.date, time: hit.time, durationMin: hit.time ? 60 : null, label: label("etkinlik", raw, hit.date, hit.time, false), from: "link" };
  }
  const title = isForm ? `Formu doldur: ${raw}` : raw;
  return { kind: "gorev", title, date: hit.date, time: deadline ? null : hit.time, durationMin: isForm ? 15 : 30, label: label("gorev", title, hit.date, null, deadline), from: "link" };
}

/** Düz metinden ("yarın 15:00 toplantı") öneri; tarih ya da saat yoksa öneri yok. */
export function suggestFromText(text: string, now = new Date()): Suggestion | null {
  const p = parseTask(text, now);
  if (!p.due && !p.time) return null;
  const title = p.title || text.trim().slice(0, 80);
  const date = p.due ?? null;
  if (date && p.time && EVENT_WORDS.test(text)) {
    return { kind: "etkinlik", title, date, time: p.time, durationMin: p.duration ?? 60, label: label("etkinlik", title, date, p.time, false), from: "metin" };
  }
  return { kind: "gorev", title, date, time: null, durationMin: p.duration ?? 30, label: label("gorev", title, date, null, false), from: "metin" };
}

/** Önce bağlantıdan, olmazsa metinden öneri. */
export function suggest(text: string, info: LinkInfo | null, now = new Date()): Suggestion | null {
  return (info && suggestFromLink(info)) || suggestFromText(text, now);
}

/**
 * Paylaşımın parçalarını (başlık, metin, bağlantı) tek metne birleştirir; bir parça başka birinin içindeyse tekrarlamaz.
 * Bağlantı ayrıca url olarak döner; metin boşsa bağlantının kendisi metin olur.
 */
export function composeShare(parts: { title?: string; text?: string; url?: string }) {
  const clip = (s: string | undefined, n: number) => (s ?? "").trim().slice(0, n);
  const url = clip(parts.url, 1000);
  const list = [clip(parts.title, 300), clip(parts.text, 1500)].filter(Boolean);
  const unique = list.filter((p, i) => !list.some((q, j) => j !== i && q.includes(p) && (q !== p || j < i)));
  let text = unique.join(" — ");
  if (url && text.includes(url)) text = text.replace(url, "").replace(/\s+/g, " ").replace(/[\s—-]+$/, "").trim();
  return { text: text || url, url: url || null };
}
