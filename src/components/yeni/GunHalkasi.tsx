"use client";

import { useEffect, useState } from "react";
import {
  dakikaAcisi, geriSayim, gunDakikasi, gunParcasi, nokta, saatMetni, TUR_ADI, turRengi, yayYolu,
  type BlokTuru,
} from "./zaman";
import "./aurora.css";

export type HalkaBlogu = { id: string; baslangic: Date; bitis: Date; tur: BlokTuru; baslik: string; /** Onay bekleyen öneri */ oneri?: boolean };

export type GunHalkasiProps = {
  bloklar: HalkaBlogu[];
  simdi: Date;
  aktif?: { baslik: string; bitis: Date };
  onSec?: (id: string) => void;
  /** Başlıkta küçük hâl: ortadaki yazı ve renk açıklaması yok */
  kompakt?: boolean;
};

/** `simdi` değerinden başlayıp saniyede bir ilerleyen saat; yeni değer gelince ona eşitlenir. */
function useIleriSaat(simdi: Date): Date {
  const taban = simdi.getTime();
  const [gecen, setGecen] = useState({ taban, ms: 0 });
  useEffect(() => {
    const baslangic = Date.now();
    const t = setInterval(() => setGecen({ taban, ms: Date.now() - baslangic }), 1000);
    return () => clearInterval(t);
  }, [taban]);
  return new Date(taban + (gecen.taban === taban ? gecen.ms : 0));
}

const M = 60;
const R = 48;

export default function GunHalkasi({ bloklar, simdi, aktif, onSec, kompakt }: GunHalkasiProps) {
  const an = useIleriSaat(simdi);
  const dilimler = bloklar
    .flatMap((blok) => {
      const parca = gunParcasi(blok.baslangic, blok.bitis, an);
      return parca ? [{ blok, parca }] : [];
    })
    .sort((a, b) => a.parca.bas - b.parca.bas);
  const turler = [...new Set(dilimler.map((d) => d.blok.tur))];
  const ibre = dakikaAcisi(gunDakikasi(an));
  const [x1, y1] = nokta(M, R - 11, ibre);
  const [x2, y2] = nokta(M, R + 9, ibre);

  return (
    <div>
      <div className={`halka-kadran${kompakt ? " halka-kompakt" : ""}`}>
        <svg viewBox="0 0 120 120" role="group" aria-label={`24 saatlik gün halkası, şimdi ${saatMetni(an)}`}>
          <circle cx={M} cy={M} r={R} fill="none" stroke="var(--au-cizgi)" strokeWidth={12} />
          {[0, 6, 12, 18].map((s) => {
            const [x, y] = nokta(M, 36, dakikaAcisi(s * 60));
            return (
              <text key={s} x={x} y={y} fontSize={5} textAnchor="middle" dominantBaseline="central" fill="var(--au-soluk)" aria-hidden>
                {String(s).padStart(2, "0")}
              </text>
            );
          })}
          {dilimler.map(({ blok, parca }) => {
            const bas = dakikaAcisi(parca.bas);
            // Çok kısa işler de görünsün
            const yol = yayYolu(M, R, bas, Math.max(dakikaAcisi(parca.son), bas + 2));
            const etiket = `${blok.oneri ? "Öneri · " : ""}${TUR_ADI[blok.tur]}: ${blok.baslik}, ${saatMetni(blok.baslangic)}–${saatMetni(blok.bitis)}`;
            return (
              <g
                key={blok.id}
                className={`halka-dilim${blok.oneri ? " halka-oneri" : ""}`}
                style={{ "--c": turRengi(blok.tur) } as React.CSSProperties}
                role={onSec ? "button" : "img"}
                tabIndex={onSec ? 0 : undefined}
                aria-label={etiket}
                onClick={onSec && (() => onSec(blok.id))}
                onKeyDown={
                  onSec &&
                  ((e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    onSec(blok.id);
                  })
                }
              >
                <title>{etiket}</title>
                <path className="halka-odak" d={yol} />
                <path className="halka-renk" d={yol} />
                <path className="halka-dokunma" d={yol} />
              </g>
            );
          })}
          <g pointerEvents="none" aria-hidden>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--au-yazi)" strokeWidth={1.8} strokeLinecap="round" />
            <circle cx={x2} cy={y2} r={2} fill="var(--au-yazi)" />
          </g>
        </svg>
        {kompakt ? (
          <div className="halka-orta halka-orta-kucuk">
            <span className="halka-sayac">{saatMetni(an)}</span>
          </div>
        ) : (
        <div className="halka-orta">
          <span className="halka-ust">ŞİMDİ</span>
          {aktif ? (
            <>
              <span className="halka-baslik">{aktif.baslik}</span>
              <span className="halka-sayac" role="timer">{geriSayim(aktif.bitis, an)}</span>
              <span className="halka-ust">kalan</span>
            </>
          ) : (
            <>
              <span className="halka-sayac">{saatMetni(an)}</span>
              <span className="halka-ust">süren iş yok</span>
            </>
          )}
        </div>
        )}
      </div>
      {!kompakt && (
      <ul className="halka-aciklama" aria-label="Renk açıklaması">
        {turler.map((t) => (
          <li key={t}>
            <span className="au-nokta" style={{ "--c": turRengi(t) } as React.CSSProperties} aria-hidden />
            {TUR_ADI[t]}
          </li>
        ))}
      </ul>
      )}
    </div>
  );
}
