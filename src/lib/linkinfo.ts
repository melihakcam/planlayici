import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import type { DateHit, LinkInfo, LinkKind } from "./oneri";

// ---------------------------------------------------------------------------
// Link bilgisi: sunucu tarafında güvenli getirme + saf ayrıştırıcılar.
// Getirme yalnızca http/https, özel/yerel adresler engelli, 5 sn, 512 KB, en çok 3 yönlendirme, çerezsiz.
// ---------------------------------------------------------------------------

export const MAX_BYTES = 512 * 1024;
export const TIMEOUT_MS = 5000;
export const MAX_REDIRECTS = 3;
const ALLOWED_PORTS = new Set(["", "80", "443", "8080", "8443"]);

// ---------- IP güvenliği ----------

function v4Parts(ip: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  return p.every((n) => n <= 255) ? p : null;
}

function blockedV4(p: number[]): boolean {
  const [a, b, c] = p;
  return (
    a === 0 || // "bu ağ"
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) || // bağlantı-yerel (bulut meta verisi dahil)
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224 // çok noktaya yayın, ayrılmış, yayın adresi
  );
}

/** IPv6 metnini 8 adet 16 bitlik parçaya açar; geçersizse null. */
function expandV6(input: string): number[] | null {
  let s = input.toLowerCase();
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1);
  // Sondaki noktalı IPv4 (::ffff:1.2.3.4) iki parçaya çevrilir.
  const dot = s.lastIndexOf(".");
  if (dot >= 0) {
    const colon = s.lastIndexOf(":");
    const v4 = v4Parts(s.slice(colon + 1));
    if (!v4) return null;
    s = `${s.slice(0, colon + 1)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const parse = (t: string) => (t === "" ? [] : t.split(":"));
  const head = parse(halves[0]);
  const tail = halves.length === 2 ? parse(halves[1]) : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8) return null;
  const out = groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  return out.some(Number.isNaN) ? null : out;
}

const v4FromGroups = (hi: number, lo: number) => [hi >> 8, hi & 255, lo >> 8, lo & 255];

/** Verilen IP (v4 ya da v6) özel, yerel ya da başka nedenle erişilmemesi gereken bir adres mi? Çözülemeyen metin de engellenir. */
export function isBlockedIp(ip: string): boolean {
  const v4 = v4Parts(ip);
  if (v4) return blockedV4(v4);
  const g = expandV6(ip);
  if (!g) return true;
  const [g0, g1, g2, g3, g4, g5, g6, g7] = g;
  if (g.every((x) => x === 0)) return true; // ::
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return true; // ::/96 (::1 ve IPv4 uyumlu)
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) return blockedV4(v4FromGroups(g6, g7)); // IPv4-eşlemeli
  if (g0 === 0x64 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return blockedV4(v4FromGroups(g6, g7)); // NAT64
  if (g0 === 0x64 && g1 === 0xff9b && g2 === 1) return true; // yerel kullanımlı NAT64 (64:ff9b:1::/48): tümü engellenir
  if (g0 === 0x2002) return blockedV4(v4FromGroups(g1, g2)); // 6to4
  if ((g0 & 0xfe00) === 0xfc00) return true; // fc00::/7 benzersiz yerel
  if ((g0 & 0xffc0) === 0xfe80) return true; // fe80::/10 bağlantı-yerel
  if ((g0 & 0xffc0) === 0xfec0) return true; // fec0::/10 eski site-yerel
  if ((g0 & 0xff00) === 0xff00) return true; // ff00::/8 çok noktaya yayın
  if (g0 === 0x2001 && g1 === 0x0db8) return true; // belgeleme
  if (g0 === 0x2001 && g1 === 0) return true; // Teredo
  return false;
}

/** Adres getirmeye uygun mu? (http/https, kimlik bilgisi yok, bilinen yerel adlar yok, IP ise genel.) */
export function checkUrl(raw: string): { ok: true; url: URL } | { ok: false; reason: string } {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, reason: "Geçersiz adres" };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, reason: "Yalnızca http/https" };
  if (u.username || u.password) return { ok: false, reason: "Kimlik bilgili adres" };
  if (!ALLOWED_PORTS.has(u.port)) return { ok: false, reason: "İzin verilmeyen bağlantı noktası" };
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return { ok: false, reason: "Sunucu adı yok" };
  if (host === "localhost" || /\.(localhost|local|internal|lan|home|corp|intranet)$/.test(host)) {
    return { ok: false, reason: "Yerel sunucu adı" };
  }
  const bare = host.startsWith("[") ? host.slice(1, -1) : host;
  if (isIP(bare) && isBlockedIp(bare)) return { ok: false, reason: "Özel ya da yerel adres" };
  // Tamamı rakam/nokta olup IP gibi okunamayan adlar (ör. 1.2.3) şüpheli sayılır.
  if (/^[\d.]+$/.test(bare) && !isIP(bare)) return { ok: false, reason: "Geçersiz adres" };
  return { ok: true, url: u };
}

// ---------- Bilinen konaklar ----------

export function hostKind(url: string): { kind: LinkKind; name: string | null } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const h = u.hostname.toLowerCase();
  const is = (d: string) => h === d || h.endsWith(`.${d}`);
  if (u.pathname.toLowerCase().endsWith(".ics")) return { kind: "ics", name: "Takvim dosyası" };
  if ((is("google.com") && h.startsWith("docs.") && u.pathname.startsWith("/forms")) || is("forms.gle")) return { kind: "form", name: "Google Forms" };
  if (is("typeform.com")) return { kind: "form", name: "Typeform" };
  if (is("forms.office.com") || is("forms.microsoft.com") || is("forms.cloud.microsoft")) return { kind: "form", name: "Microsoft Forms" };
  if (/(^|\.)eventbrite\.[a-z.]+$/.test(h)) return { kind: "event", name: "Eventbrite" };
  if (is("meetup.com")) return { kind: "event", name: "Meetup" };
  if (is("lu.ma") || is("luma.com")) return { kind: "event", name: "Luma" };
  return null;
}

/** Metindeki ilk http(s) bağlantısı (sondaki noktalama atılır). */
export function firstUrl(text: string): string | null {
  const m = /https?:\/\/[^\s<>"'\])}]+/i.exec(text);
  return m ? m[0].replace(/[.,;:!?]+$/, "") : null;
}

// ---------- Tarih çıkarma ----------

const MONTHS: Record<string, number> = {
  ocak: 1, şubat: 2, subat: 2, mart: 3, nisan: 4, mayıs: 5, mayis: 5, haziran: 6, temmuz: 7,
  ağustos: 8, agustos: 8, eylül: 9, eylul: 9, ekim: 10, kasım: 11, kasim: 11, aralık: 12, aralik: 12,
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};
const MONTH_RE = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");

const lowerTr = (s: string) =>
  Array.from(s, (ch) => {
    const l = ch.toLocaleLowerCase("tr");
    return l.length === ch.length ? l : ch;
  }).join("");

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function validDate(y: number, m: number, d: number) {
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

const DEADLINE_BEFORE = /(son\s*(gün|gun|tarih|başvuru|basvuru|katılım|katilim|teslim|cevap|kayıt|kayit)|en\s*geç|deadline|due(\s*date)?|closes?|closing|ends?|until|expires?|last\s*day|register\s*by|apply\s*by|\bby)\s*[:\-–]?\s*$/;
const DEADLINE_AFTER = /^(?:['’]?\w{0,3})?\s*(kadar|tarihine\s*kadar)\b/;
const EVENT_BEFORE = /((?<![a-zçğıöşü])tarih|date|when|zaman|başlangıç|baslangic|starts?|starting|etkinlik|event|saat|time|tarihi)\s*[:\-–]?\s*$/;

type Raw = { index: number; end: number; y: number | null; m: number; d: number };

function findDates(low: string): Raw[] {
  const out: Raw[] = [];
  const add = (m: RegExpExecArray, y: number | null, mo: number, d: number) => out.push({ index: m.index, end: m.index + m[0].length, y, m: mo, d });
  let m: RegExpExecArray | null;
  const a = /(?<![\d.])(\d{1,2})[./](\d{1,2})[./](20\d{2})(?!\d)/g;
  while ((m = a.exec(low))) add(m, Number(m[3]), Number(m[2]), Number(m[1]));
  const b = /(?<!\d)(20\d{2})-(\d{2})-(\d{2})(?!\d)/g;
  while ((m = b.exec(low))) add(m, Number(m[1]), Number(m[2]), Number(m[3]));
  const c = new RegExp(`(?<![\\d.])(\\d{1,2})(?:st|nd|rd|th)?\\.?\\s*(?:of\\s+)?(${MONTH_RE})(?![a-zçğıöşü])(?:\\s*,?\\s*(20\\d{2})(?!\\d))?`, "g");
  while ((m = c.exec(low))) add(m, m[3] ? Number(m[3]) : null, MONTHS[m[2]], Number(m[1]));
  const d = new RegExp(`(?<![a-zçğıöşü])(${MONTH_RE})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:.])(?:\\s*,?\\s*(20\\d{2})(?!\\d))?`, "g");
  while ((m = d.exec(low))) add(m, m[3] ? Number(m[3]) : null, MONTHS[m[1]], Number(m[2]));
  return out;
}

function findTime(low: string, r: Raw): string | null {
  const after = low.slice(r.end, r.end + 28);
  const ampm = /^[\s,–\-@]*(?:at\s*)?(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/.exec(after);
  if (ampm) {
    let h = Number(ampm[1]) % 12;
    if (ampm[3] === "pm") h += 12;
    return `${pad(h)}:${ampm[2] ?? "00"}`;
  }
  const t24 = /^[\s,–\-@]*(?:saat\s*|at\s*|da\s*|'?(?:de|da|te|ta)\s*)?([01]?\d|2[0-3])[:.]([0-5]\d)(?!\d)/.exec(after);
  if (t24) return `${pad(Number(t24[1]))}:${t24[2]}`;
  const before = low.slice(Math.max(0, r.index - 14), r.index);
  const tb = /([01]?\d|2[0-3]):([0-5]\d)[\s,–\-]*$/.exec(before);
  return tb ? `${pad(Number(tb[1]))}:${tb[2]}` : null;
}

/**
 * Metindeki tarihleri bulur ("12 Aralık", "12.12.2026", "Dec 12", "2026-12-12"); yanındaki saati ve
 * "son gün / deadline" gibi ipuçlarını da okur. Geçmiş tarihler atılır; yılsız tarih bugünden sonraki ilk gün olur.
 * Sıralama: son gün ipuçlu, etkinlik ipuçlu, diğerleri; kendi içinde en yakın tarih önde.
 */
export function extractDates(text: string, now = new Date(), limit = 5): DateHit[] {
  const low = lowerTr(text.replace(/[’‘]/g, "'"));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const horizon = new Date(today.getFullYear() + 2, today.getMonth(), today.getDate());
  const hits: DateHit[] = [];
  const seen = new Set<string>();
  for (const r of findDates(low)) {
    if (r.m < 1 || r.m > 12 || r.d < 1 || r.d > 31) continue;
    let y = r.y;
    if (y === null) {
      y = today.getFullYear();
      if (validDate(y, r.m, r.d) && new Date(y, r.m - 1, r.d) < today) y++;
    }
    if (!validDate(y, r.m, r.d)) continue;
    const dt = new Date(y, r.m - 1, r.d);
    if (dt < today || dt > horizon) continue;
    const date = ymd(dt);
    const ctxBefore = low.slice(Math.max(0, r.index - 40), r.index);
    const ctxAfter = low.slice(r.end, r.end + 30);
    const time = findTime(low, r);
    let kind: DateHit["kind"] = "diger";
    if (DEADLINE_BEFORE.test(ctxBefore) || DEADLINE_AFTER.test(ctxAfter)) kind = "sonGun";
    else if (EVENT_BEFORE.test(ctxBefore) || time) kind = "etkinlik";
    const key = `${date}|${time ?? ""}|${kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({ date, time, kind, raw: text.slice(r.index, r.end).trim().slice(0, 40) });
  }
  const rank = { sonGun: 0, etkinlik: 1, diger: 2 } as const;
  hits.sort((x, y) => rank[x.kind] - rank[y.kind] || x.date.localeCompare(y.date));
  return hits.slice(0, limit);
}

// ---------- HTML ve ICS ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…" };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : all;
    }
    return ENTITIES[e.toLowerCase()] ?? all;
  });
}

const clean = (s: string | undefined | null, max = 300) => (s ? decodeEntities(s).replace(/\s+/g, " ").trim().slice(0, max) : "");

function metaContent(html: string, key: string): string {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const name = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    if (name !== key) continue;
    const c = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (c) return clean(c[1] ?? c[2]);
  }
  return "";
}

export type HtmlInfo = {
  title: string;
  ogTitle: string;
  ogDescription: string;
  icsUrl: string | null;
  jsonLdDates: DateHit[];
  text: string;
};

/** schema.org Event işaretlemesindeki startDate / endDate değerleri (yazıldığı yerel saatle). */
function jsonLdDates(html: string, now: Date): DateHit[] {
  const out: DateHit[] = [];
  const today = ymd(now);
  for (const m of html.matchAll(/"startDate"\s*:\s*"(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/g)) {
    if (m[1] >= today && validDate(+m[1].slice(0, 4), +m[1].slice(5, 7), +m[1].slice(8, 10))) {
      out.push({ date: m[1], time: m[2] ?? null, kind: "etkinlik", raw: "startDate" });
    }
  }
  return out.slice(0, 2);
}

export function parseHtml(html: string, base: string, now = new Date()): HtmlInfo {
  const head = html.slice(0, 200_000);
  const title = clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1]);
  let icsUrl: string | null = null;
  for (const m of head.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+\.ics(?:\?[^"']*)?)["']/gi)) {
    try {
      icsUrl = new URL(decodeEntities(m[1]), base).toString();
      break;
    } catch {}
  }
  const text = clean(
    head
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " "),
    20_000,
  );
  return {
    title,
    ogTitle: metaContent(head, "og:title"),
    ogDescription: metaContent(head, "og:description") || metaContent(head, "description"),
    icsUrl,
    jsonLdDates: jsonLdDates(head, now),
    text,
  };
}

/** Basit .ics ayrıştırma: ilk VEVENT'in başlığı ve başlangıcı (zaman dilimi olduğu gibi okunur). */
export function parseIcs(ics: string, now = new Date()): { title: string; hit: DateHit } | null {
  const lines = ics.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const start = lines.findIndex((l) => /^BEGIN:VEVENT/i.test(l));
  if (start < 0) return null;
  let title = "";
  let hit: DateHit | null = null;
  for (const l of lines.slice(start)) {
    if (/^END:VEVENT/i.test(l)) break;
    const s = /^SUMMARY[^:]*:(.*)$/i.exec(l);
    if (s) title = s[1].replace(/\\([,;nN\\])/g, (_, c: string) => (c === "n" || c === "N" ? " " : c)).trim().slice(0, 200);
    const d = /^DTSTART[^:]*:(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/i.exec(l);
    if (d && !hit && validDate(+d[1], +d[2], +d[3])) {
      hit = { date: `${d[1]}-${d[2]}-${d[3]}`, time: d[4] ? `${d[4]}:${d[5]}` : null, kind: "etkinlik", raw: "DTSTART" };
    }
  }
  return hit && hit.date >= ymd(now) ? { title, hit } : null;
}

/** Bir sayfadan çıkan bilgileri tek özete çevirir (ağ erişimi yok; test edilebilir). */
export function summarize(finalUrl: string, contentType: string, body: string, now = new Date()): LinkInfo {
  const host = (() => {
    try {
      return new URL(finalUrl).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  })();
  const known = hostKind(finalUrl);
  const info: LinkInfo = {
    url: finalUrl,
    host,
    title: "",
    ogTitle: "",
    ogDescription: "",
    kind: known?.kind ?? "sayfa",
    site: known?.name ?? null,
    dates: [],
    icsUrl: null,
  };
  if (/text\/calendar/i.test(contentType) || known?.kind === "ics") {
    const ev = parseIcs(body, now);
    info.kind = "ics";
    if (ev) {
      info.title = ev.title;
      info.dates = [ev.hit];
    }
    return info;
  }
  const h = parseHtml(body, finalUrl, now);
  info.title = h.title;
  info.ogTitle = h.ogTitle;
  info.ogDescription = h.ogDescription;
  info.icsUrl = h.icsUrl;
  const own = `${h.title} . ${h.ogTitle} . ${h.ogDescription} . ${h.text}`;
  const seen = new Set<string>();
  info.dates = [...h.jsonLdDates, ...extractDates(own, now, 8)]
    .filter((d) => {
      const k = `${d.date}|${d.time ?? ""}`;
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .slice(0, 5);
  if (info.kind === "sayfa" && h.icsUrl) info.kind = "etkinlik" as LinkKind;
  return info;
}

// ---------- Güvenli getirme ----------

/** Bağlantı kurulacak adresi kendimiz çözer ve doğrularız; böylece kontrol ile bağlantı arasında DNS değişemez. */
function safeLookup(hostname: string, options: dns.LookupOptions | number | undefined, cb: (...args: unknown[]) => void) {
  const all = typeof options === "object" && options?.all;
  dns.lookup(hostname, { all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs.length || addrs.some((a) => isBlockedIp(a.address))) return cb(new Error("Özel ya da yerel adres"));
    if (all) return cb(null, addrs);
    cb(null, addrs[0].address, addrs[0].family);
  });
}

type Fetched = { status: number; location: string | null; contentType: string; body: string };

function fetchOnce(u: URL, deadline: number): Promise<Fetched> {
  return new Promise((resolve, reject) => {
    const left = deadline - Date.now();
    if (left <= 0) return reject(new Error("Zaman aşımı"));
    const lib = u.protocol === "https:" ? https : http;
    const req = lib.request(
      u,
      {
        method: "GET",
        lookup: safeLookup as never,
        headers: {
          "user-agent": "Mozilla/5.0 (compatible; PlanlayiciOnizleme/1.0)",
          accept: "text/html,application/xhtml+xml,text/calendar;q=0.9,*/*;q=0.1",
          "accept-encoding": "identity",
          "accept-language": "tr,en;q=0.8",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const contentType = String(res.headers["content-type"] ?? "");
        const location = typeof res.headers.location === "string" ? res.headers.location : null;
        if (status >= 300 && status < 400) {
          res.resume();
          return resolve({ status, location, contentType, body: "" });
        }
        if (!/text\/(html|plain|calendar)|application\/xhtml/i.test(contentType)) {
          res.destroy();
          return resolve({ status, location, contentType, body: "" });
        }
        const chunks: Buffer[] = [];
        let size = 0;
        const finish = () => {
          const buf = Buffer.concat(chunks);
          const cs = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1] ?? /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(buf.subarray(0, 4096).toString("latin1"))?.[1] ?? "utf-8";
          let body: string;
          try {
            body = new TextDecoder(cs).decode(buf);
          } catch {
            body = buf.toString("utf8");
          }
          resolve({ status, location, contentType, body });
        };
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) {
            chunks.push(c.subarray(0, c.length - (size - MAX_BYTES)));
            res.destroy();
            return finish();
          }
          chunks.push(c);
        });
        res.on("end", finish);
        res.on("error", () => finish());
        res.on("close", finish);
      },
    );
    req.setTimeout(left, () => req.destroy(new Error("Zaman aşımı")));
    const timer = setTimeout(() => req.destroy(new Error("Zaman aşımı")), left);
    req.on("close", () => clearTimeout(timer));
    req.on("error", reject);
    req.end();
  });
}

/**
 * Bağlantıyı güvenle getirip özetler. Hata olursa (engelli adres, zaman aşımı…) null döner;
 * çağıran bağlantıyı yine de ham haliyle kaydeder.
 */
export async function fetchLinkInfo(raw: string, now = new Date()): Promise<LinkInfo | null> {
  const deadline = Date.now() + TIMEOUT_MS;
  let current = raw;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const chk = checkUrl(current);
      if (!chk.ok) return null;
      const r = await fetchOnce(chk.url, deadline);
      if (r.status >= 300 && r.status < 400 && r.location) {
        current = new URL(r.location, chk.url).toString();
        continue;
      }
      if (r.status >= 400) return summarize(current, "", "", now);
      return summarize(current, r.contentType, r.body, now);
    }
  } catch {
    return null;
  }
  return null;
}
