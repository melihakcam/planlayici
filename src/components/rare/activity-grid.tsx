/*
 * Rare UI (https://rareui.com) - github-activity bileşeninin ızgarasından uyarlandı.
 * Copyright (c) 2026 Swami Malode. Lisans: MIT + Commons Clause + Attribution.
 * Değişiklikler: ağ çağrıları ve depo paneli çıkarıldı, Türkçe etiketler, tema renkleri, `m` kullanımı.
 */
"use client";

import { useMemo, useState } from "react";
import { m } from "../motion";

export type ActivityDay = { date: string; level: 0 | 1 | 2 };

const WEEKS = 16;
const COLUMN_STAGGER = 0.012;
const LEVEL_BG = ["color-mix(in srgb, var(--chart-a) 10%, var(--panel-2))", "color-mix(in srgb, var(--chart-a) 45%, transparent)", "linear-gradient(135deg, var(--g2), var(--g3))"];
const LEVEL_TEXT = ["kayıt yok", "planlandı", "gün kapatıldı"];
const FMT = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long" });

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Pazartesi başlangıçlı haftalar halinde son 16 hafta; hücreye dokununca/gelince açıklama görünür. */
export default function ActivityGrid({ days, today }: { days: ActivityDay[]; today: string }) {
  const [active, setActive] = useState<{ date: string; level: number } | null>(null);
  const weeks = useMemo(() => {
    const map = new Map(days.map((d) => [d.date, d.level]));
    const end = new Date(`${today}T12:00:00`);
    const monday = new Date(end);
    monday.setDate(end.getDate() - ((end.getDay() + 6) % 7));
    const out: { date: string; level: number; future: boolean }[][] = [];
    for (let w = WEEKS - 1; w >= 0; w--) {
      const col: { date: string; level: number; future: boolean }[] = [];
      for (let d = 0; d < 7; d++) {
        const x = new Date(monday);
        x.setDate(monday.getDate() - w * 7 + d);
        const key = ymd(x);
        col.push({ date: key, level: map.get(key) ?? 0, future: key > today });
      }
      out.push(col);
    }
    return out;
  }, [days, today]);

  return (
    <div>
      <div className="flex justify-between gap-[3px]" role="img" aria-label="Son 16 haftada planlanan ve kapatılan günler" onPointerLeave={() => setActive(null)}>
        {weeks.map((col, wi) => (
          <div key={wi} className="flex min-w-0 flex-1 flex-col gap-[3px]">
            {col.map((c) => (
              <m.button
                key={c.date}
                type="button"
                disabled={c.future}
                aria-label={`${FMT.format(new Date(`${c.date}T12:00:00`))}: ${LEVEL_TEXT[c.level]}`}
                onPointerEnter={() => setActive(c)}
                onFocus={() => setActive(c)}
                onClick={() => setActive(c)}
                className="aspect-square w-full max-w-[18px] self-center rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                style={{ background: LEVEL_BG[c.level], opacity: c.future ? 0.25 : 1 }}
                initial={{ scale: 0.4 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1], delay: wi * COLUMN_STAGGER }}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="muted mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span aria-live="polite" className="min-h-4">
          {active ? `${FMT.format(new Date(`${active.date}T12:00:00`))} · ${LEVEL_TEXT[active.level]}` : "Ayrıntı için bir kareye dokun."}
        </span>
        <span className="flex items-center gap-1.5" aria-hidden>
          {LEVEL_BG.map((b, i) => (
            <span key={i} className="flex items-center gap-1">
              <span className="h-3 w-3 rounded-[3px]" style={{ background: b }} />
              {LEVEL_TEXT[i]}
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}
