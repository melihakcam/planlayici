"use client";

import { Newspaper } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { fmtTime, useApi } from "@/lib/client";
import { onChanged } from "./toast";

type Brief = { title: string; lines: string[]; href: string; kind: string; createdMs: number };

/** Günün özeti: sabah / gün içi / akşam özetlerinden en yenisi (kural tabanlı, kısa cümleler). */
export default function BriefCard() {
  const r = useApi<{ brief: Brief | null }>("/api/ozet");
  useEffect(() => onChanged(r.reload));
  const b = r.data?.brief;
  if (!b) return null;
  return (
    <section className="card space-y-2" aria-label="Günün özeti">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <Newspaper size={18} className="text-brand-600" /> Günün özeti · {b.title}
        </h2>
        <span className="muted text-xs">{fmtTime(new Date(b.createdMs))}</span>
      </div>
      <ul className="space-y-1 text-sm">
        {b.lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
      {b.kind === "aksam" && b.href !== "/" && (
        <Link href={b.href} className="inline-block text-sm font-semibold text-brand-600 hover:underline">
          Yarını planla
        </Link>
      )}
    </section>
  );
}
