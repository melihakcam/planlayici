"use client";

import { useEffect } from "react";
import { useApi } from "@/lib/client";
import type { SeriDurumu } from "@/lib/seri";
import ActivityGrid from "./rare/activity-grid";
import { onChanged } from "./toast";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Son 16 haftanın tutarlılık haritası: hangi günler planlandı, hangileri kapatıldı */
export default function TutarlilikHaritasi() {
  const s = useApi<SeriDurumu>("/api/seri");
  useEffect(() => onChanged(s.reload));
  if (!s.data) return null;
  return (
    <section className="card space-y-3">
      <h2 className="font-semibold">Tutarlılık</h2>
      <ActivityGrid days={s.data.days} today={today()} />
    </section>
  );
}
