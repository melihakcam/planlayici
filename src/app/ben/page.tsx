"use client";

import { BarChart3, CalendarRange, ChevronRight, Clock, Flame, LogOut, Plug, Settings } from "lucide-react";
import Link from "next/link";
import { clearQueue, flushQueue } from "@/lib/capture";
import IlkKurulum from "@/components/IlkKurulum";
import SeriRozeti from "@/components/SeriRozeti";
import TwinCard from "@/components/TwinCard";

const GRUPLAR = [
  [
    { href: "/istatistik", ad: "İstatistik", Ikon: BarChart3 },
    { href: "/aliskanliklar", ad: "Alışkanlıklar", Ikon: Flame },
    { href: "/haftalik", ad: "Haftalık gözden geçirme", Ikon: CalendarRange },
  ],
  [
    { href: "/programim", ad: "Programım (ders, vardiya, yol, uyku)", Ikon: Clock },
    { href: "/baglantilar", ad: "Bağlantılar", Ikon: Plug },
    { href: "/ayarlar", ad: "Ayarlar", Ikon: Settings },
  ],
];

async function cikis() {
  await flushQueue();
  clearQueue();
  await fetch("/api/giris", { method: "DELETE" }).catch(() => {});
  window.location.href = "/giris";
}

export default function BenPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Ben</h1>
        <SeriRozeti tone="dark" />
      </header>
      <TwinCard />
      {GRUPLAR.map((grup, i) => (
        <nav key={i} className="card py-1">
          {grup.map(({ href, ad, Ikon }) => (
            <Link key={href} href={href} className="flex min-h-12 items-center gap-3">
              <Ikon size={18} className="text-brand-600" aria-hidden />
              <span className="flex-1">{ad}</span>
              <ChevronRight size={16} className="muted" aria-hidden />
            </Link>
          ))}
        </nav>
      ))}
      <IlkKurulum />
      <button onClick={cikis} className="card flex min-h-12 w-full items-center gap-3 py-1 text-left">
        <LogOut size={18} className="text-brand-600" aria-hidden />
        <span className="flex-1">Çıkış</span>
      </button>
    </div>
  );
}
