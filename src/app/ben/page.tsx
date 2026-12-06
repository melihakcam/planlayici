"use client";

import { BarChart3, CalendarRange, ChevronRight, Clock, Flame, GraduationCap, Plug, Settings } from "lucide-react";
import Link from "next/link";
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
    { href: "/ders-programi", ad: "Ders programı", Ikon: GraduationCap },
    { href: "/baglantilar", ad: "Bağlantılar", Ikon: Plug },
    { href: "/ayarlar", ad: "Ayarlar", Ikon: Settings },
  ],
];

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
    </div>
  );
}
