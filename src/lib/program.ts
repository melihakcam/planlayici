/** Günün sabit iskeleti: dersler, mesai, vardiyalar, yol süreleri ve uygulanmış gün şablonları. */
import { listCourses } from "./courses";
import { cikislar, yagisaGore, yagisTamponlari, type Cikis } from "./engine/cikis";
import { oneOffShifts, withTravel } from "./engine/daymodel";
import { isWorkTitle } from "./engine/place";
import { sablonCikislari, sablonDolu, sablonsuz } from "./engine/sablon";
import { skeletonBusy, type Slot } from "./engine/window";
import { yagisVarMi } from "./hava";
import { templateDays } from "./sablonlar";
import type { Settings } from "./settings";
import type { EventRow } from "./types";

/** Hava tahmini yalnızca yakın günler için sorulur */
const FORECAST_MS = 3 * 864e5;

export async function sabitProgram(s: Settings, fromMs: number, toMs: number, events: EventRow[]) {
  const [courses, days] = await Promise.all([listCourses(), templateDays(fromMs, toMs)]);
  const timed = events
    .filter((e) => !e.all_day)
    .map((e) => ({ start: e.start_ms, end: e.end_ms, title: e.title, calendar: e.calendar_id, taskId: e.task_id, series: e.series_id }));
  const school: Slot[] = sablonsuz(
    skeletonBusy({
      fromMs,
      toMs,
      courses,
      semesterStart: s.semesterStart,
      semesterEnd: s.semesterEnd,
      skipRanges: (s.examWeeks ?? []).filter((x) => x.skipClasses && x.start && x.end).map((x) => ({ start: x.start, end: x.end })),
    }),
    days,
  );
  const job = sablonsuz(s.jobBlock ? skeletonBusy({ fromMs, toMs, courses: [], job: s.jobBlock }) : [], days);
  const shifts = sablonsuz(oneOffShifts(s.shifts, fromMs, toMs), days);
  const workEvents = timed.filter((e) => !e.taskId && !e.series?.startsWith("oturum:") && isWorkTitle(e.title));
  const work = [...job, ...shifts, ...sablonsuz(workEvents, days)];

  const base: Cikis[] = [...cikislar("ders", school, s.travelSchoolMin), ...cikislar("vardiya", work, s.travelWorkMin), ...sablonCikislari(days)];
  const now = Date.now();
  const pos = s.cityPos;
  const exits = pos
    ? await yagisaGore(base, async (bas, bit) => (bit > now && bas < now + FORECAST_MS ? yagisVarMi(pos.lat, pos.lon, new Date(bas), new Date(bit)).then((r) => r?.yagis ?? null) : null))
    : base;

  const busy: Slot[] = [
    // Şablonlu günde dersler şablondan gelir; ders programından takvime yazılmış kayıtlar sayılmaz.
    ...timed.filter((e) => e.calendar !== "local:okul" || sablonsuz([e], days).length > 0),
    ...school,
    ...job,
    ...shifts,
    ...withTravel(sablonsuz(work, days), s.travelWorkMin),
    ...withTravel(school, s.travelSchoolMin),
    ...sablonDolu(days),
    ...yagisTamponlari(exits),
  ];
  return { busy, exits };
}
