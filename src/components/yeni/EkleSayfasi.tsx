"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { haftaDagilimi, saatMetni, vurguParcalari } from "./zaman";
import "./aurora.css";

export type AnlasilanCipi = {
  id: string;
  etiket: string;
  tur: "tur" | "tarih" | "saat" | "sure" | "oturum" | "kisi" | "oncelik" | "liste" | "tekrar" | "diger";
  /** Anlaşılmadı; dokununca eklenir */
  bos?: boolean;
};
export type Oturum = { gun: Date; baslangic: Date; bitis: Date };

export type EkleSayfasiProps = {
  acik: boolean;
  onKapat: () => void;
  deger: string;
  onDegistir: (metin: string) => void;
  onPlanla: () => void;
  onTakvimeEkle: () => void;
  slotMikrofon?: React.ReactNode;
  anlasilan?: AnlasilanCipi[];
  /** Dokunulan etiket: altında düzeltici açılır */
  seciliCip?: string | null;
  onCipSec?: (id: string | null) => void;
  duzeltici?: React.ReactNode;
  /** Metindeki karakter aralıkları (son hariç) */
  vurgular?: { bas: number; son: number }[];
  oturumlar?: Oturum[];
  /** Grafiğin altındaki kısa açıklama */
  not?: string;
  /** Ek alanlar ve ikincil düğmeler */
  ek?: React.ReactNode;
  /** Saat anlaşıldıysa ana düğme "Takvime ekle" olur */
  takvimOncelikli?: boolean;
};

const CIP_IKONU: Record<AnlasilanCipi["tur"], string> = {
  tur: "🏆",
  tarih: "📅",
  saat: "🕒",
  sure: "⏱",
  oncelik: "🚩",
  liste: "#",
  tekrar: "🔁",
  oturum: "✂️",
  kisi: "👥",
  diger: "✓",
};

const ODAKLANABILIR =
  'a[href], button:not(:disabled), textarea:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

export default function EkleSayfasi(props: EkleSayfasiProps) {
  const [hazir, setHazir] = useState(false);
  useEffect(() => setHazir(true), []);
  if (!hazir || !props.acik) return null;
  return createPortal(<Sayfa {...props} />, document.body);
}

function Sayfa({
  onKapat, deger, onDegistir, onPlanla, onTakvimeEkle, slotMikrofon, anlasilan = [], seciliCip = null, onCipSec, duzeltici, vurgular = [], oturumlar = [], not, ek, takvimOncelikli,
}: EkleSayfasiProps) {
  const baslik = useId();
  const kok = useRef<HTMLDivElement>(null);
  const kutu = useRef<HTMLTextAreaElement>(null);
  const ayna = useRef<HTMLDivElement>(null);
  const kapat = useRef(onKapat);
  kapat.current = onKapat;

  // Yalnızca açılışta: odağı içeri al, içeride tut, kapanınca geri ver
  useEffect(() => {
    const onceki = document.activeElement as HTMLElement | null;
    const tasma = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    kutu.current?.focus();
    const tus = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing) {
        e.preventDefault();
        kapat.current();
        return;
      }
      if (e.key !== "Tab" || !kok.current) return;
      const hedefler = [...kok.current.querySelectorAll<HTMLElement>(ODAKLANABILIR)];
      if (!hedefler.length) return;
      const ilk = hedefler[0];
      const son = hedefler[hedefler.length - 1];
      const odak = document.activeElement;
      const disarida = !kok.current.contains(odak);
      if (e.shiftKey && (odak === ilk || disarida)) {
        e.preventDefault();
        son.focus();
      } else if (!e.shiftKey && (odak === son || disarida)) {
        e.preventDefault();
        ilk.focus();
      }
    };
    document.addEventListener("keydown", tus);
    return () => {
      document.removeEventListener("keydown", tus);
      document.body.style.overflow = tasma;
      onceki?.focus();
    };
  }, []);

  const hafta = haftaDagilimi(oturumlar);
  const enCok = Math.max(1, ...hafta.gunler.map((g) => g.dakika));
  const bos = !deger.trim();

  return (
    <div className="aurora ekle-perde" onPointerDown={(e) => e.target === e.currentTarget && onKapat()}>
      <div ref={kok} className="aurora ekle-sayfa" role="dialog" aria-modal="true" aria-labelledby={baslik}>
        <div className="cam ekle-ic">
          <div className="ekle-ust">
            <h2 id={baslik}>Ne var aklında?</h2>
            <div className="ekle-ust-sag">
              {slotMikrofon}
              <button type="button" className="ekle-kapat" onClick={onKapat} aria-label="Kapat">
                <X size={18} aria-hidden />
              </button>
            </div>
          </div>
          <div className="ekle-yazi">
            <div ref={ayna} className="ekle-ayna" aria-hidden>
              {vurguParcalari(deger, vurgular).map((p, i) =>
                p.vurgulu ? <mark key={i}>{p.metin}</mark> : <span key={i}>{p.metin}</span>,
              )}
              {"\n"}
            </div>
            <textarea
              ref={kutu}
              className="ekle-kutu"
              rows={3}
              value={deger}
              aria-label="Eklenecek şey"
              placeholder="yarışma başvurusu son gün 20 aralık 3 sa"
              onChange={(e) => onDegistir(e.target.value)}
              onScroll={(e) => {
                if (ayna.current) ayna.current.scrollTop = e.currentTarget.scrollTop;
              }}
            />
          </div>
          {anlasilan.length > 0 && (
            <ul className="ekle-cipler" aria-label="Anladığım">
              {anlasilan.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className={`ekle-cip${c.bos ? " bos" : ""}`}
                    aria-pressed={seciliCip === c.id}
                    aria-label={`${c.etiket}: düzelt`}
                    onClick={() => onCipSec?.(seciliCip === c.id ? null : c.id)}
                  >
                    <span aria-hidden>{c.bos ? "+" : CIP_IKONU[c.tur]} </span>
                    {c.etiket}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {seciliCip && duzeltici && <div className="ekle-duzeltici">{duzeltici}</div>}
          {oturumlar.length > 0 && (
            <>
              <p className="ekle-not">Hazırlık oturumları haftaya şöyle yerleşir:</p>
              <div className="ekle-grafik" aria-hidden>
                {hafta.gunler.map((g) => (
                  <div key={g.gun.getTime()} className="ekle-gun">
                    <div className="ekle-sutun-yeri">
                      <div
                        className={`ekle-sutun${g.dakika ? " dolu" : ""}`}
                        style={{ height: g.dakika ? `${30 + (g.dakika / enCok) * 70}%` : "14%" }}
                      />
                    </div>
                    {g.gun.toLocaleDateString("tr-TR", { weekday: "short" })}
                  </div>
                ))}
              </div>
              <ul className="au-gizli">
                {oturumlar.map((o) => (
                  <li key={o.baslangic.getTime()}>
                    {o.gun.toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" })},{" "}
                    {saatMetni(o.baslangic)}–{saatMetni(o.bitis)}
                  </li>
                ))}
              </ul>
              {hafta.disarida > 0 && <p className="ekle-not">+{hafta.disarida} oturum sonraki haftalarda</p>}
            </>
          )}
          {not && <p className="ekle-not">{not}</p>}
          <div className="ekle-dugmeler">
            <button type="button" className={takvimOncelikli ? undefined : "ana"} onClick={onPlanla} disabled={bos}>Planla ve ekle</button>
            <button type="button" className={takvimOncelikli ? "ana" : undefined} onClick={onTakvimeEkle} disabled={bos}>Takvime ekle</button>
          </div>
          {ek}
        </div>
      </div>
    </div>
  );
}
