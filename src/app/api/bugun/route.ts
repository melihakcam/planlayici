import { listCourses } from "@/lib/courses";
import { addDays, parseYmd } from "@/lib/db";
import { oneOffShifts, withTravel } from "@/lib/engine/daymodel";
import { sablonDolu } from "@/lib/engine/sablon";
import { atTime, skeletonBusy, type Slot } from "@/lib/engine/window";
import { dayBounds } from "@/lib/gun";
import { json, route } from "@/lib/http";
import { getInsight } from "@/lib/insight";
import { templateDays } from "@/lib/sablonlar";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

type Sabit = Slot & { tur: "uyku" | "ders" | "vardiya" | "yol"; baslik: string };

/** Gün halkası ve zaman çizelgesi için takvimde etkinlik olarak durmayan sabit bloklar. */
export const GET = route(async () => {
  const { date } = await dayBounds(Date.now());
  const day = parseYmd(date);
  const from = day.getTime();
  const to = addDays(day, 1).getTime();
  const [s, courses, templates, insight] = await Promise.all([getSettings(), listCourses(), templateDays(from, to), getInsight()]);
  const etiket = (tur: Sabit["tur"], baslik: string) => (x: Slot) => ({ ...x, tur, baslik });
  const bugunde = (x: Slot) => x.start >= from && x.start < to;

  const sablon = templates.get(date);
  let sabit: Sabit[];
  if (sablon) {
    const ad = { yol: "Yol", vardiya: "Vardiya", ders: "Ders", yemek: "Yemek", diger: "Dolu" } as const;
    sabit = sablonDolu(new Map([[date, sablon]])).map((x, i) => {
      const kind = sablon.blocks[i].kind;
      return { ...x, tur: kind === "yol" || kind === "vardiya" ? kind : "ders", baslik: ad[kind] };
    });
  } else {
    const okulda = (!s.semesterStart || date >= s.semesterStart) && (!s.semesterEnd || date <= s.semesterEnd);
    const sinav = (s.examWeeks ?? []).some((x) => x.skipClasses && date >= x.start && date <= x.end);
    const dersler: Sabit[] = !okulda || sinav
      ? []
      : courses
          .filter((c) => c.weekday === day.getDay())
          .map((c) => ({ start: atTime(day, c.start_time), end: atTime(day, c.end_time), tur: "ders" as const, baslik: c.name }));
    const mesai = [
      ...(s.jobBlock ? skeletonBusy({ fromMs: from, toMs: to, courses: [], job: s.jobBlock }) : []),
      ...oneOffShifts(s.shifts, from, to),
    ].filter(bugunde);
    sabit = [
      ...dersler,
      ...mesai.map(etiket("vardiya", "Vardiya")),
      ...withTravel(dersler, s.travelSchoolMin).map(etiket("yol", "Yol")),
      ...withTravel(mesai, s.travelWorkMin).map(etiket("yol", "Yol")),
    ];
  }
  const uyku: Sabit[] = [{ start: from, end: atTime(day, s.sleep.wake), tur: "uyku", baslik: "Uyku" }];
  const yatis = atTime(day, s.sleep.bedtime);
  if (yatis > atTime(day, "12:00")) uyku.push({ start: yatis, end: to, tur: "uyku", baslik: "Uyku" });
  return json({ date, sabit: [...uyku, ...sabit], enerji: insight.profile });
});
