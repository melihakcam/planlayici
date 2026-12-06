"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { programBos } from "@/components/IlkKurulum";
import { useApi } from "@/lib/client";
import type { Course } from "@/lib/courses";
import type { Settings } from "@/lib/settings";

/** Kurulum atlandıysa ve Programım hâlâ boşsa Bugün ekranında görünen tek satırlık hatırlatma. */
export default function ProgramHatirlatma({ kompakt }: { kompakt?: boolean } = {}) {
  const settings = useApi<Settings>("/api/settings");
  const courses = useApi<Course[]>("/api/courses");
  const [atlandi, setAtlandi] = useState(false);
  useEffect(() => {
    const oku = () => {
      try {
        setAtlandi(localStorage.getItem("planlayici:kurulum-atlandi") === "1");
      } catch {}
    };
    oku();
    window.addEventListener("planlayici:kurulum", oku);
    return () => window.removeEventListener("planlayici:kurulum", oku);
  }, []);
  if (!atlandi || !settings.data || !courses.data || !programBos(settings.data, courses.data.length)) return null;
  return (
    <Link
      href="/programim"
      className={kompakt ? "flex min-h-11 items-center justify-between gap-2 text-sm font-medium text-brand-700 hover:underline dark:text-brand-200" : "card flex min-h-12 items-center justify-between gap-2 text-sm font-medium"}
    >
      <span>Programını tamamla, plan daha doğru olsun</span>
      <span aria-hidden>→</span>
    </Link>
  );
}
