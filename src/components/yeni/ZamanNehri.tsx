"use client";

import { useId } from "react";
import { BOLUM_ADI, dalgaYolu, nehirBolumleri, saatMetni, TUR_ADI, turRengi, type BlokTuru } from "./zaman";
import "./aurora.css";

export type NehirOgesi = {
  id: string;
  baslangic: Date;
  bitis: Date;
  baslik: string;
  alt?: string;
  tur: BlokTuru;
  sabit?: boolean;
  oneri?: boolean;
};

export type ZamanNehriProps = {
  ogeler: NehirOgesi[];
  simdi: Date;
  /** Saat başına enerji (24 değer) */
  enerji?: number[];
  onSec?: (id: string) => void;
};

export default function ZamanNehri({ ogeler, simdi, enerji, onSec }: ZamanNehriProps) {
  const gecis = useId();
  return (
    <div className="nehir">
      {enerji && enerji.length > 1 && (
        <>
          <svg className="nehir-dalga" viewBox="0 0 260 46" preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id={gecis} x1="0" x2="1">
                <stop offset="0" stopColor="var(--blob1, #cfc7ff)" />
                <stop offset="1" stopColor="var(--blob3, #ffc2dc)" />
              </linearGradient>
            </defs>
            <path d={dalgaYolu(enerji, 260, 46)} fill={`url(#${gecis})`} />
          </svg>
          <div className="nehir-enerji" aria-hidden>enerjin</div>
        </>
      )}
      {nehirBolumleri(ogeler, simdi).map(({ bolum, satirlar }) => (
        <section key={bolum} aria-label={BOLUM_ADI[bolum]}>
          <h3 className="nehir-bolum">{BOLUM_ADI[bolum]}</h3>
          <ol className="nehir-liste">
            {satirlar.map((s) =>
              s.simdi ? (
                <li key="simdi" className="nehir-simdi">
                  <span className="au-gizli">Şimdi </span>
                  {saatMetni(simdi)}
                </li>
              ) : (
                <li
                  key={s.oge.id}
                  className={`nehir-satir${s.oge.oneri ? " nehir-oneri" : ""}`}
                  style={s.oge.oneri ? undefined : ({ "--c": turRengi(s.oge.tur) } as React.CSSProperties)}
                >
                  <time className="nehir-saat">{saatMetni(s.oge.baslangic)}</time>
                  <div
                    className={`cam nehir-kart${s.oge.sabit ? " sabit" : ""}`}
                    role={onSec ? "button" : undefined}
                    tabIndex={onSec ? 0 : undefined}
                    onClick={onSec && (() => onSec(s.oge.id))}
                    onKeyDown={onSec && ((e) => e.key === "Enter" && onSec(s.oge.id))}
                  >
                    <b>{s.oge.baslik}</b>
                    <small>
                      <span className="au-gizli">
                        {TUR_ADI[s.oge.tur]}, bitiş {saatMetni(s.oge.bitis)}
                        {s.oge.sabit ? ", sabit" : ""}.{" "}
                      </span>
                      {[s.oge.oneri && "Öneri", s.oge.alt].filter(Boolean).join(": ")}
                    </small>
                  </div>
                </li>
              ),
            )}
          </ol>
        </section>
      ))}
    </div>
  );
}
