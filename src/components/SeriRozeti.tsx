"use client";

import { Flame } from "lucide-react";
import { useApi } from "@/lib/client";
import { streakLine } from "@/lib/engine/streak";
import type { SeriDurumu } from "@/lib/seri";
import { onChanged } from "./toast";
import { useEffect } from "react";

/** Küçük alev rozeti: planlama ve gün sonu kapanışı serileri. Seri kopmuşsa suçlamadan yeniden başlama cümlesi. */
export default function SeriRozeti({ tone = "light", className = "" }: { tone?: "light" | "dark"; className?: string }) {
  const s = useApi<SeriDurumu>("/api/seri");
  useEffect(() => onChanged(s.reload));
  const d = s.data;
  if (!d) return null;
  const items = (["plan", "close"] as const).filter((k) => d[k].current > 0);
  const onHero = tone === "light";
  if (items.length === 0) {
    // Hiç seri yoksa tek satır nazik davet (yalnızca daha önce seri olduysa ya da hiç başlamadıysa)
    return (
      <p className={`flex items-center gap-1.5 text-xs ${onHero ? "text-white/85" : "muted"} ${className}`}>
        <Flame size={14} aria-hidden /> {streakLine("plan", d.plan)}
      </p>
    );
  }
  return (
    <ul className={`flex flex-wrap gap-2 ${className}`} aria-label="Seriler">
      {items.map((k) => (
        <li
          key={k}
          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            onHero ? "bg-white/20 text-white ring-1 ring-white/30" : "bg-orange-100 text-streak-600 dark:bg-orange-500/15 dark:text-streak-500"
          }`}
        >
          <Flame size={14} fill="currentColor" aria-hidden />
          {streakLine(k, d[k])}
        </li>
      ))}
    </ul>
  );
}
