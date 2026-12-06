"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { api, ymd } from "@/lib/client";
import type { Settings } from "@/lib/settings";
import { emitChanged, toast } from "./toast";

/** Tek seferlik vardiya ekler. Bugün, takvim ve Programım'da aynı şekilde kullanılır. */
export default function VardiyaEkle({ gun, onEklendi, className = "" }: { gun?: string; onEklendi?: () => void; className?: string }) {
  const [date, setDate] = useState(gun ?? ymd(new Date()));
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const [mesgul, setMesgul] = useState(false);

  const ekle = async () => {
    if (mesgul) return;
    if (end <= start) return toast("Bitiş saati başlangıçtan sonra olmalı", "error");
    setMesgul(true);
    try {
      const cur = await api<Settings>("/api/settings");
      await api("/api/settings", { method: "PUT", body: { shifts: [...cur.shifts, { date, start, end }] } });
      toast("Vardiya eklendi", "success");
      emitChanged();
      onEklendi?.();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setMesgul(false);
    }
  };

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <input type="date" className="input min-h-11 w-40" aria-label="Vardiya günü" value={date} onChange={(e) => setDate(e.target.value)} />
      <input type="time" className="input min-h-11 w-28" aria-label="Vardiya başlangıcı" value={start} onChange={(e) => setStart(e.target.value)} />
      <input type="time" className="input min-h-11 w-28" aria-label="Vardiya bitişi" value={end} onChange={(e) => setEnd(e.target.value)} />
      <button type="button" className="btn-primary min-h-11" onClick={ekle} disabled={mesgul || !date}>
        <Plus size={16} aria-hidden /> Vardiya ekle
      </button>
    </div>
  );
}
