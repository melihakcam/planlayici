/** 90 → "1 sa 30 dk", 240 → "4 sa", 45 → "45 dk" (capacity.ts ile aynı; motor dosyaları birbirini çalışma anında içe aktarmaz) */
function formatMinutes(min: number): string {
  const m = Math.max(0, Math.round(min / 5) * 5);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} dk`;
  return r === 0 ? `${h} sa` : `${h} sa ${r} dk`;
}

/** Sabah / gün içi / akşam özetleri: kural tabanlı, kısa ve somut Türkçe cümleler (saf, veritabanına dokunmaz). */
export type BriefKind = "sabah" | "gunici" | "aksam";
export type Brief = {
  kind: BriefKind;
  title: string;
  lines: string[];
  /** Bildirim: başlık + en çok 2 kısa satır */
  push: { title: string; body: string };
  href: string;
};

const pad = (n: number) => String(n).padStart(2, "0");
const hm = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** 10:00 → "10", 10:30 → "10:30" (bildirimde yer kazanmak için) */
const hShort = (ms: number) => {
  const d = new Date(ms);
  return d.getMinutes() === 0 ? String(d.getHours()) : `${d.getHours()}:${pad(d.getMinutes())}`;
};
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const list = (items: string[], max = 3) => (items.length > max ? `${items.slice(0, max).join(", ")} +${items.length - max}` : items.join(", "));

export type FixedItem = { title: string; startMs: number; endMs: number; kind: "ders" | "is" | "diger" };
const FIXED_LABEL: Record<FixedItem["kind"], string> = { ders: "Ders", is: "İş", diger: "" };
const fixedText = (f: FixedItem, short = false) => {
  const label = FIXED_LABEL[f.kind] || clip(f.title, 18);
  return short ? `${label} ${hShort(f.startMs)}–${hShort(f.endMs)}` : `${label} ${hm(f.startMs)}–${hm(f.endMs)}`;
};

export type MorningInput = {
  fixed: FixedItem[];
  freeMin: number;
  /** En önemli işler (en çok 3 gösterilir) */
  top: { title: string }[];
  /** Geçmiş veriden öğrenilmiş en verimli saat penceresi; veri yoksa null */
  best: { startHour: number; endHour: number } | null;
  capacity: { level: "ok" | "dolu" | "asiri"; messages: string[] } | null;
  coach: string[];
};

export function morningBrief(i: MorningInput): Brief {
  const fixed = [...i.fixed].sort((a, b) => a.startMs - b.startMs);
  const lines: string[] = [];
  lines.push(fixed.length ? `Sabit saatler: ${list(fixed.map((f) => fixedText(f)))}.` : "Bugün sabit bir programın yok.");
  lines.push(i.freeMin > 0 ? `Boş zaman: ${formatMinutes(i.freeMin)}.` : "Bugün boş zaman kalmadı.");
  const top = i.top.slice(0, 3).map((t) => t.title);
  lines.push(top.length ? `Öncelik: ${top.join(", ")}.` : "Bugüne işaretli iş yok; Planla'dan en önemli 3 işi seç.");
  if (i.best) lines.push(`En verimli saatlerin ${pad(i.best.startHour)}:00–${pad(i.best.endHour)}:00; derin işi buraya koy.`);
  if (i.capacity && i.capacity.level !== "ok" && i.capacity.messages[0]) lines.push(`Dikkat: ${i.capacity.messages[0]}`);
  for (const c of i.coach.slice(0, 2)) lines.push(c);

  const fixedShort = fixed.length ? fixed.slice(0, 2).map((f) => fixedText(f, true)).join(", ") : "Sabit program yok";
  const free = i.freeMin > 0 ? `boş ${formatMinutes(i.freeMin)}` : "boş zaman yok";
  const body = [clip(`${fixedShort} · ${free}`, 60), top.length ? clip(`Öncelik: ${top.map((t) => clip(t, 22)).join(", ")}`, 60) : "Bugüne işaretli iş yok"].join("\n");
  return { kind: "sabah", title: "Bugünün özeti", lines, push: { title: "Günaydın · bugünün özeti", body }, href: "/" };
}

export type MiddayInput = {
  slot: 1 | 2;
  doneCount: number;
  plannedCount: number;
  /** Saati geçmiş ama bitmemiş blokların toplam dakikası */
  behindMin: number;
  /** Planlanandan önce bitirilen blokların kazandırdığı dakika */
  aheadMin: number;
  /** Bugün otomatik ya da onayla kaydırılan işlerin adları */
  moved: string[];
  next: { title: string; startMs: number } | null;
};

/** Plan ne kadar geride (+) ya da önde (−), dakika */
export const paceMin = (i: Pick<MiddayInput, "behindMin" | "aheadMin">) => i.behindMin - i.aheadMin;

export function middayBrief(i: MiddayInput): Brief {
  const lines: string[] = [];
  lines.push(i.doneCount > 0 ? `Şu ana kadar ${i.doneCount} iş bitti.` : i.plannedCount > 0 ? "Henüz biten iş yok." : "Bugün planlı blok yok.");
  const pace = paceMin(i);
  let paceShort = "plan yolunda";
  if (i.plannedCount > 0 || i.doneCount > 0) {
    if (Math.abs(pace) < 10) lines.push("Plan yolunda.");
    else if (pace > 0) (lines.push(`Plan ${formatMinutes(pace)} geride.`), (paceShort = `${formatMinutes(pace)} geride`));
    else (lines.push(`Plan ${formatMinutes(-pace)} önde.`), (paceShort = `${formatMinutes(-pace)} önde`));
  }
  if (i.moved.length) lines.push(`Kaydırılan: ${list(i.moved)}.`);
  if (i.next) lines.push(`Sıradaki: ${i.next.title} (${hm(i.next.startMs)}).`);

  const second = i.moved.length ? `Kaydırılan: ${clip(list(i.moved, 2), 44)}` : i.next ? `Sıradaki: ${clip(i.next.title, 30)} ${hm(i.next.startMs)}` : "";
  const first = clip(`${i.doneCount} iş bitti · ${paceShort}`, 60);
  return {
    kind: "gunici",
    title: i.slot === 1 ? "Öğlen durumu" : "İkindi durumu",
    lines,
    push: { title: i.slot === 1 ? "Öğlen durumu" : "İkindi durumu", body: second ? `${first}\n${second}` : first },
    href: "/",
  };
}

export type EveningInput = {
  done: string[];
  carried: { title: string; postponed: number }[];
  /** Bu hafta ve geçen haftanın tamamlama oranı (0–1) ile biten blok sayısı; veri yoksa null */
  trend: { thisRate: number | null; lastRate: number | null; thisDone: number; lastDone: number } | null;
  tomorrow: { planned: boolean; taskCount: number; plannedMin: number; overloaded: boolean };
  /** Dijital ikizden tek cümlelik öğrenme notu */
  note?: string | null;
};

const pct = (x: number) => `%${Math.round(x * 100)}`;

export function eveningBrief(i: EveningInput): Brief {
  const lines: string[] = [];
  const done = i.done.length;
  const carried = i.carried.length;
  lines.push(done || carried ? `Bugün ${done} iş bitti${carried ? `, ${carried} iş devretti` : ""}.` : "Bugün kayıtlı iş yok.");
  if (carried) lines.push(`Devreden: ${list(i.carried.map((c) => c.title))}. Yarın yeniden planlayabilir, küçültebilir ya da bırakabilirsin.`);
  const t = i.trend;
  if (t && t.thisRate !== null) {
    if (t.lastRate !== null) {
      const diff = Math.round((t.thisRate - t.lastRate) * 100);
      const word = diff >= 5 ? "geçen haftadan iyi" : diff <= -5 ? "geçen haftanın gerisinde" : "geçen haftayla aynı";
      lines.push(`Hafta gidişatı: tamamlama ${pct(t.thisRate)} (geçen hafta ${pct(t.lastRate)}), ${word}.`);
    } else lines.push(`Bu hafta tamamlama oranın ${pct(t.thisRate)}.`);
  }
  const tm = i.tomorrow;
  let tomorrowShort: string;
  if (tm.planned) {
    lines.push(`Yarının planı hazır: ${tm.taskCount} iş, ${formatMinutes(tm.plannedMin)}.`);
    tomorrowShort = "Yarının planı hazır";
  } else {
    lines.push(tm.overloaded ? "Yarın dolu görünüyor; planı kurarken bazı işleri çıkar." : "Yarın için plan yok; 1 dakikada kur.");
    tomorrowShort = "Yarını planlayalım";
  }
  if (i.note) lines.push(i.note);
  const first = done || carried ? `${done} iş bitti${carried ? `, ${carried} devretti` : ""}` : "Bugün kayıtlı iş yok";
  return { kind: "aksam", title: "Akşam özeti", lines, push: { title: "Akşam özeti", body: `${first}\n${tomorrowShort}` }, href: tm.planned ? "/" : "/planla?sekme=yarin" };
}
