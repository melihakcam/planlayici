import { addDays, ymd } from "./client";

export type ParsedTask = {
  title: string;
  due: string | null;
  priority: number | null;
  duration: number | null;
  project: string | null;
  repeat: "daily" | "weekly" | "monthly" | null;
  /** Tekrarın hangi günler olduğu (0 = pazar … 6 = cumartesi). */
  repeatDays: number[] | null;
  /** "HH:MM" */
  time: string | null;
  timePref: "sabah" | "ogle" | "aksam" | null;
  /** Kişi adı (yazıldığı gibi) ya da ikisi için "ikimiz". */
  assignee: string | null;
  energy: "derin" | "hafif" | null;
};

const WEEKDAYS: Record<string, number> = {
  pazar: 0,
  pazartesi: 1,
  salı: 2,
  sali: 2,
  çarşamba: 3,
  carsamba: 3,
  perşembe: 4,
  persembe: 4,
  cuma: 5,
  cumartesi: 6,
};

const MONTHS: Record<string, number> = {
  ocak: 0,
  şubat: 1,
  mart: 2,
  nisan: 3,
  mayıs: 4,
  haziran: 5,
  temmuz: 6,
  ağustos: 7,
  eylül: 8,
  ekim: 9,
  kasım: 10,
  aralık: 11,
};

const NUMBER_WORDS: Record<string, number> = {
  bir: 1,
  iki: 2,
  üç: 3,
  dört: 4,
  beş: 5,
  altı: 6,
  yedi: 7,
  sekiz: 8,
  dokuz: 9,
  on: 10,
};

const DAY = "pazartesi|salı|sali|çarşamba|carsamba|perşembe|persembe|cumartesi|cuma|pazar";
const DAY_SUFFIX = "(?:'?(?:y[aeıiuü]|[aeıi]|[dt][ae]n|[dt][ae]|n[ıiuü]n))?";
const CASE_SUFFIX = "(?:'?(?:dan|den|tan|ten|da|de|ta|te|ye|ya|a|e))?";
const KADAR = "(?:\\s+kadar)?";
const MONTH = Object.keys(MONTHS).join("|");

const NOT_NAMES = new Set([
  "bu", "şu", "o", "ve", "ya", "ben", "sen", "her", "bir", "kadar", "yarın", "bugün", "birlikte", "beraber",
]);

const num = (s: string) => Number(s.replace(",", "."));

/** Türkçe büyük/küçük harf dönüşümü; uzunluğu korur (indeksler orijinalle aynı kalsın). */
function lowerTr(s: string) {
  return Array.from(s, (ch) => {
    const l = ch.toLocaleLowerCase("tr");
    return l.length === ch.length ? l : ch;
  }).join("");
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/**
 * Hızlı görev ekleme ayrıştırıcısı.
 * Örnek: "Rapor yaz yarın 45dk !1 #iş", "Spor her gün 1s", "Fatura öde 15.10",
 * "Esma ile toplantı cumaya kadar saat 3te 1.5 saat", "Koşu hafta içi her gün sabah"
 */
export function parseTask(input: string, now = new Date()): ParsedTask {
  const raw = input.trim();
  let orig = ` ${raw.replace(/’/g, "'").replace(/[,;]+(?=\s|$)/g, "")} `;
  let low = lowerTr(orig);
  const out: ParsedTask = {
    title: "",
    due: null,
    priority: null,
    duration: null,
    project: null,
    repeat: null,
    repeatDays: null,
    time: null,
    timePref: null,
    assignee: null,
    energy: null,
  };

  /** Eşleşen parçayı (orijinal ve küçük harfli metinden) siler. fn false dönerse silmez. */
  const take = (re: RegExp, fn: (m: RegExpExecArray, original: string) => unknown) => {
    const m = re.exec(low);
    if (!m) return false;
    if (fn(m, orig.slice(m.index, m.index + m[0].length)) === false) return false;
    orig = `${orig.slice(0, m.index)} ${orig.slice(m.index + m[0].length)}`;
    low = `${low.slice(0, m.index)} ${low.slice(m.index + m[0].length)}`;
    return true;
  };

  const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const setDue = (d: Date) => (out.due = ymd(d));
  const inDays = (n: number) => setDue(addDays(now, n));

  let pref = null as ParsedTask["timePref"];
  let night = false as boolean;
  const setPref = (word: string) => {
    if (word.startsWith("sabah") || word.includes("önce")) pref = "sabah";
    else if (word.startsWith("öğle")) pref = "ogle";
    else {
      pref = "aksam";
      night = word.startsWith("gece");
    }
  };

  // --- öncelik, proje
  take(/\s(?:!|p)([1-4])(?=\s)/, (m) => void (out.priority = Number(m[1])));
  take(/\s#([\p{L}\p{N}_-]+)(?=\s)/u, (_m, o) => void (out.project = o.trim().slice(1)));

  // --- tekrar
  const allDays = (s: string) => [...new Set([...s.matchAll(new RegExp(DAY, "g"))].map((x) => WEEKDAYS[x[0]]))].sort((a, b) => a - b);
  const repeatSet = (r: ParsedTask["repeat"], days: number[] | null) => {
    out.repeat = r;
    out.repeatDays = days;
  };
  take(/\s(?:hafta\s?içi\s+her\s?gün|her\s?gün\s+hafta\s?içi)(?=\s)/, () => repeatSet("daily", [1, 2, 3, 4, 5]));
  take(/\s(?:her\s+hafta\s?sonu|hafta\s?sonları)(?=\s)/, () => repeatSet("weekly", [0, 6]));
  take(new RegExp(`\\sher\\s+((?:${DAY})(?:\\s+(?:ve\\s+)?(?:${DAY}))*)(?=\\s)`), (m) => repeatSet("weekly", allDays(m[1])));
  take(/\sher\s+(sabah|akşam|gece)(?=\s)/, (m) => {
    setPref(m[1]);
    repeatSet("daily", null);
  });
  take(/\sher\s?(gün|hafta|ay)(?=\s)/, (m) => repeatSet(({ gün: "daily", hafta: "weekly", ay: "monthly" } as const)[m[1] as "gün" | "hafta" | "ay"], null));

  // --- enerji
  take(/\s(derin|zor|odak|hafif|kolay|rutin)(?:\s+(?:iş|çalışma))?(?=\s)/, (m) => void (out.energy = ["derin", "zor", "odak"].includes(m[1]) ? "derin" : "hafif"));

  // --- süre
  take(
    /\s(\d+(?:[.,]\d+)?)\s?(?:saat|sa|s)\s?(?:ve\s+)?(\d+)\s?(?:dakika|dk|d)(?:lik|lık|luk|lük)?(?=\s)/,
    (m) => void (out.duration = Math.round(num(m[1]) * 60 + Number(m[2]))),
  );
  take(/\s(\d+|bir|iki|üç|dört|beş)\s+buçuk\s+saat(?:lik|lık|luk|lük)?(?=\s)/, (m) => {
    const n = NUMBER_WORDS[m[1]] ?? Number(m[1]);
    out.duration = Math.round((n + 0.5) * 60);
  });
  take(/\s(yarım|çeyrek)\s+saat(?:lik|lık)?(?=\s)/, (m) => void (out.duration = m[1] === "yarım" ? 30 : 15));
  take(/\s(bir|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on)\s+saat(?:lik|lık|luk|lük)?(?=\s)/, (m) => void (out.duration = NUMBER_WORDS[m[1]] * 60));
  take(/\s(\d+(?:[.,]\d+)?)\s?(dakika|dk|saat|sa|s)(?:lik|lık|luk|lük)?(?=\s)/, (m) => {
    const n = num(m[1]);
    out.duration = Math.round(m[2].startsWith("d") ? n : n * 60);
  });

  // --- saat
  let rawTime = null as { h: number; min: number; colon: boolean } | null;
  const setTime = (h: number, min: number, colon: boolean) => {
    if (h > 23 || min > 59) return false as const;
    rawTime = { h, min, colon };
  };
  take(
    /\s(sabah|akşam|gece|öğleden\s+sonra|öğlenden\s+sonra)[a-zçğıöşü]*\s+(\d{1,2})'?(?:te|ta|de|da|ye|ya|e|a)(?=\s)/,
    (m) => {
      if (setTime(Number(m[2]), 0, false) === false) return false;
      setPref(m[1]);
    },
  );
  take(/\s(?:saat\s+)?(\d{1,2}):([0-5]\d)(?:'?(?:te|ta|de|da))?(?=\s)/, (m) => setTime(Number(m[1]), Number(m[2]), true));
  take(/\ssaat\s+(\d{1,2})(?:'?(?:te|ta|de|da|ye|ya|e|a))?(?=\s)/, (m) => setTime(Number(m[1]), 0, false));

  // --- günün bölümü
  take(/\s(öğleden\s+önce|öğlenden\s+önce)(?=\s)/, () => setPref("önce"));
  take(/\s(öğleden\s+sonra(?:ları)?|öğlenden\s+sonra|öğlen(?:leyin)?(?!\s+(?:yemeği|arası|molası)))(?=\s)/, (m) => setPref(m[1].startsWith("öğlen") && !m[1].includes("sonra") ? "öğlen" : "öğle"));
  take(/\s(sabah(?:ları|leyin|a|ı)?|akşam(?:ları|leyin|üstü|a|ı)?|gece(?:ye|leri|leyin)?)(?!\s+yemeği)(?=\s)/, (m) => setPref(m[1]));
  if (rawTime) {
    const { h, min, colon } = rawTime;
    let hh = h;
    if (h >= 1 && h <= 12) {
      if (pref === "ogle") hh = h <= 6 ? h + 12 : h;
      else if (pref === "aksam") {
        if (night && h <= 5) hh = h;
        else if (night && h === 12) hh = 0;
        else hh = h < 12 ? h + 12 : h;
      } else if (pref === null && !colon && h <= 6) hh = h + 12;
    }
    out.time = `${pad(hh)}:${pad(min)}`;
    if (!pref) pref = hh < 12 ? "sabah" : hh < 18 ? "ogle" : "aksam";
  }
  out.timePref = pref;

  // --- tarih / son tarih
  take(/\s(\d+)\s+(gün|hafta)\s+(?:içinde|içerisinde|sonra)(?=\s)/, (m) => inDays(Number(m[1]) * (m[2] === "hafta" ? 7 : 1)));
  take(new RegExp(`\\s(?:((?:gelecek|önümüzdeki|bu)\\s+hafta|haftaya|bu|gelecek|önümüzdeki)\\s+)?(${DAY})${DAY_SUFFIX}${KADAR}(?=\\s)`), (m) => {
    const wd = WEEKDAYS[m[2]];
    const dow = now.getDay();
    if (m[1] && /gelecek|önümüzdeki|haftaya/.test(m[1]) && m[1] !== "bu hafta") {
      const toNextMonday = ((8 - dow) % 7) || 7;
      inDays(toNextMonday + ((wd + 6) % 7));
    } else {
      let diff = (wd - dow + 7) % 7;
      if (diff === 0) diff = 7;
      inDays(diff);
    }
  });
  take(/\s(?:bu\s+)?hafta\s?sonu(?:na|nda)?(\s+kadar)?(?=\s)/, (m) => inDays(((m[1] ? 0 : 6) - now.getDay() + 7) % 7));
  take(/\s(?:bu\s+)?ay(?:ın)?\s*sonu(?:na|nda|nu)?(?:\s+kadar)?(?=\s)/, () => setDue(new Date(now.getFullYear(), now.getMonth() + 1, 0)));
  take(new RegExp(`\\s(?:bugün|bugun)(?:'?e)?${KADAR}(?=\\s)`), () => inDays(0));
  take(new RegExp(`\\s(?:yarın|yarin)(?:'?a)?${KADAR}(?=\\s)`), () => inDays(1));
  take(new RegExp(`\\s(?:öbür\\s+gün|obur\\s+gun|ertesi\\s+gün)(?:'?(?:e|ü))?${KADAR}(?=\\s)`), () => inDays(2));
  take(new RegExp(`\\s(?:(?:gelecek|önümüzdeki)\\s+hafta(?:'?ya)?|haftaya)${KADAR}(?=\\s)`), () => inDays(7));
  take(new RegExp(`\\s(\\d{1,2})[./](\\d{1,2})(?:[./](\\d{2,4}))?${CASE_SUFFIX}${KADAR}(?=\\s)`), (m) => {
    const d = Number(m[1]);
    const mo = Number(m[2]) - 1;
    let y = m[3] ? Number(m[3]) : now.getFullYear();
    if (y < 100) y += 2000;
    const date = new Date(y, mo, d);
    if (date.getMonth() !== mo || date.getDate() !== d) return false;
    if (!m[3] && date < today0) date.setFullYear(y + 1);
    setDue(date);
  });
  take(new RegExp(`\\s(\\d{1,2})\\s+(${MONTH})${CASE_SUFFIX}(?:\\s+(\\d{4}))?${KADAR}(?=\\s)`), (m) => {
    const d = Number(m[1]);
    const mo = MONTHS[m[2]];
    let y = m[3] ? Number(m[3]) : now.getFullYear();
    const date = new Date(y, mo, d);
    if (date.getMonth() !== mo || date.getDate() !== d) return false;
    if (!m[3] && date < today0) date.setFullYear(y + 1);
    setDue(date);
  });

  // --- kişi
  take(/\s@([\p{L}\p{N}_]+)(?=\s)/u, (_m, o) => void (out.assignee = o.trim().slice(1)));
  take(/\sikimiz(?=\s)/, () => void (out.assignee = "ikimiz"));
  if (!out.assignee) {
    take(/\s(\p{L}[\p{L}\p{N}]+)\s+ile(?=\s)/u, (m, o) => {
      if (NOT_NAMES.has(m[1])) return false;
      out.assignee = o.trim().split(/\s+/)[0];
    });
  }
  if (!out.assignee) {
    take(/\s(\p{L}[\p{L}\p{N}]+)'(?:y?la|y?le)(?=\s)/u, (m, o) => {
      if (NOT_NAMES.has(m[1])) return false;
      out.assignee = o.trim().split("'")[0];
    });
  }

  const title = orig.replace(/\s+/g, " ").replace(/^[\s,;:.-]+|[\s,;:-]+$/g, "").trim();
  out.title = title || raw;
  return out;
}
