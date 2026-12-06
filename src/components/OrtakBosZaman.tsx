"use client";

import { useApi } from "@/lib/client";

type Free = { users: { id: string }[]; slots: { start: string; end: string }[] };

const day = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" });
const hm = (iso: string) => new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });

/** Bu hafta ikinizin de boş olduğu saatler. Yalnızca dolu/boş bilgisi gelir; karşı tarafın etkinlikleri görünmez. */
export default function OrtakBosZaman() {
  const free = useApi<Free>("/api/ortak?days=7");
  const two = (free.data?.users.length ?? 0) >= 2;
  const slots = (free.data?.slots ?? []).filter((s) => Date.parse(s.end) - Date.parse(s.start) >= 30 * 60_000);
  const byDay = new Map<string, Free["slots"]>();
  for (const s of slots) byDay.set(day(s.start), [...(byDay.get(day(s.start)) ?? []), s]);
  return (
    <div className="card">
      <h3 className="mb-1 text-sm font-semibold">Ortak boş zaman · önümüzdeki 7 gün</h3>
      {free.loading && <p className="muted text-sm">Hesaplanıyor…</p>}
      {free.error && <p className="muted text-sm">{free.error}</p>}
      {free.data && !two && <p className="muted text-sm">İkinci hesap eklenince ortak boş saatler burada görünür.</p>}
      {free.data && two && slots.length === 0 && <p className="muted text-sm">Bu hafta ikinizin de boş olduğu bir aralık yok.</p>}
      {[...byDay.entries()].map(([d, list]) => (
        <p key={d} className="text-sm">
          <span className="font-medium">{d}:</span> {list.map((s) => `${hm(s.start)}–${hm(s.end)}`).join(" · ")}
        </p>
      ))}
    </div>
  );
}
