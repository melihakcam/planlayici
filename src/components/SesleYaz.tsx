"use client";

import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

type TanimaSonucu = {
  isFinal: boolean;
  [index: number]: { transcript: string };
};

type TanimaOlayi = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: TanimaSonucu;
  };
};

type Tanima = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((olay: TanimaOlayi) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type TanimaYapicisi = new () => Tanima;

function tanimaYapicisi(): TanimaYapicisi | null {
  if (typeof window === "undefined") return null;
  const pencere = window as unknown as {
    SpeechRecognition?: TanimaYapicisi;
    webkitSpeechRecognition?: TanimaYapicisi;
  };
  return pencere.SpeechRecognition ?? pencere.webkitSpeechRecognition ?? null;
}

export default function SesleYaz({ onText }: { onText: (text: string, final: boolean) => void }) {
  const [destekli, setDestekli] = useState(false);
  const [dinliyor, setDinliyor] = useState(false);
  const tanima = useRef<Tanima | null>(null);
  const geriCagri = useRef(onText);

  geriCagri.current = onText;

  useEffect(() => {
    setDestekli(tanimaYapicisi() !== null);
    return () => {
      tanima.current?.abort();
      tanima.current = null;
    };
  }, []);

  if (!destekli) return null;

  const durdur = () => {
    tanima.current?.stop();
  };

  const basla = () => {
    const Yapici = tanimaYapicisi();
    if (!Yapici) return;
    const yeni = new Yapici();
    yeni.lang = "tr-TR";
    yeni.continuous = true;
    yeni.interimResults = true;
    yeni.onresult = (olay) => {
      let kesin = "";
      let ara = "";
      for (let i = olay.resultIndex; i < olay.results.length; i++) {
        const sonuc = olay.results[i];
        const metin = sonuc[0]?.transcript ?? "";
        if (sonuc.isFinal) kesin += metin;
        else ara += metin;
      }
      if (kesin.trim()) geriCagri.current(kesin.trim(), true);
      if (ara.trim()) geriCagri.current(ara.trim(), false);
    };
    yeni.onerror = () => {
      tanima.current = null;
      setDinliyor(false);
    };
    yeni.onend = () => {
      tanima.current = null;
      setDinliyor(false);
    };
    tanima.current = yeni;
    try {
      yeni.start();
      setDinliyor(true);
    } catch {
      tanima.current = null;
      setDinliyor(false);
    }
  };

  return (
    <button
      type="button"
      className={cn(
        "btn-ghost relative rounded-full px-3",
        dinliyor && "border-red-300 text-red-600 dark:border-red-500/40 dark:text-red-400",
      )}
      onClick={() => (dinliyor ? durdur() : basla())}
      aria-pressed={dinliyor}
      aria-label={dinliyor ? "Dinlemeyi durdur" : "Sesle yaz"}
      title={dinliyor ? "Dinlemeyi durdur" : "Sesle yaz"}
    >
      {dinliyor && (
        <span
          className="pointer-events-none absolute inset-0 rounded-full bg-red-400/40 animate-ping motion-reduce:animate-none"
          aria-hidden
        />
      )}
      {dinliyor ? <Square size={16} aria-hidden /> : <Mic size={16} aria-hidden />}
    </button>
  );
}
