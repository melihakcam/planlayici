import { CalendarDays, CheckSquare, Plus, Sun, User } from "lucide-react";
import Link from "next/link";
import "./aurora.css";

export type Sekme = "bugun" | "takvim" | "gorevler" | "ben";

export type AltSekmelerProps = {
  aktif: Sekme;
  onEkle: () => void;
  /** Verilirse sekmeler bağlantı yerine düğme olur */
  onSec?: (sekme: Sekme) => void;
  /** Ekranın altına sabitler */
  sabit?: boolean;
};

const SEKMELER: { id: Sekme; ad: string; yol: string; Ikon: typeof Sun }[] = [
  { id: "bugun", ad: "Bugün", yol: "/", Ikon: Sun },
  { id: "takvim", ad: "Takvim", yol: "/takvim", Ikon: CalendarDays },
  { id: "gorevler", ad: "Görevler", yol: "/gorevler", Ikon: CheckSquare },
  { id: "ben", ad: "Ben", yol: "/ayarlar", Ikon: User },
];

export default function AltSekmeler({ aktif, onEkle, onSec, sabit }: AltSekmelerProps) {
  const sekme = ({ id, ad, yol, Ikon }: (typeof SEKMELER)[number]) => {
    const ortak = { className: "sekme", "aria-current": id === aktif ? ("page" as const) : undefined };
    const icerik = (
      <>
        <Ikon size={19} aria-hidden />
        {ad}
      </>
    );
    return onSec ? (
      <button key={id} type="button" onClick={() => onSec(id)} {...ortak}>{icerik}</button>
    ) : (
      <Link key={id} href={yol} {...ortak}>{icerik}</Link>
    );
  };
  return (
    <div className={`aurora sekme-kap${sabit ? " sabit" : ""}`}>
      <nav className="cam sekmeler" aria-label="Alt sekmeler">
        {SEKMELER.slice(0, 2).map(sekme)}
        <button type="button" className="sekme-arti" onClick={onEkle} aria-label="Yeni ekle">
          <Plus size={28} aria-hidden />
        </button>
        {SEKMELER.slice(2).map(sekme)}
      </nav>
    </div>
  );
}
