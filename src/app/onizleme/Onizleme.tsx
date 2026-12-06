"use client";

import { useEffect, useState } from "react";
import AltSekmeler, { type Sekme } from "@/components/yeni/AltSekmeler";
import Bento from "@/components/yeni/Bento";
import EkleSayfasi from "@/components/yeni/EkleSayfasi";
import GunHalkasi, { type HalkaBlogu } from "@/components/yeni/GunHalkasi";
import RiskRozeti from "@/components/yeni/RiskRozeti";
import ZamanNehri, { type NehirOgesi } from "@/components/yeni/ZamanNehri";
import { gunEkle } from "@/components/yeni/zaman";

const TEMALAR = ["mor", "okyanus", "gunbatimi", "orman"];
const ENERJI = [1, 1, 1, 1, 1, 1, 2, 4, 6, 8, 9, 8, 6, 5, 4, 5, 6, 6, 5, 6, 7, 5, 3, 2];

function ornekVeri() {
  const bugun = new Date();
  const saat = (s: number, d = 0, gun = 0) => {
    const t = gunEkle(bugun, gun);
    t.setHours(s, d, 0, 0);
    return t;
  };
  const halka: HalkaBlogu[] = [
    { id: "uyku", tur: "uyku", baslik: "Uyku", baslangic: saat(23, 30, -1), bitis: saat(7) },
    { id: "yol", tur: "yol", baslik: "Okula yol", baslangic: saat(7, 55), bitis: saat(8, 40) },
    { id: "ders", tur: "ders", baslik: "Veri Tabanı", baslangic: saat(8, 40), bitis: saat(11, 30) },
    { id: "rapor", tur: "derin", baslik: "Rapor: giriş bölümü", baslangic: saat(12, 30), bitis: saat(13, 7) },
    { id: "market", tur: "ortak", baslik: "Market alışverişi", baslangic: saat(13, 40), bitis: saat(14, 20) },
    { id: "fatura", tur: "is", baslik: "Faturayı öde", baslangic: saat(15, 10), bitis: saat(15, 22) },
    { id: "vardiya", tur: "vardiya", baslik: "Vardiya", baslangic: saat(16, 30), bitis: saat(22) },
    { id: "basvuru", tur: "songun", baslik: "Yarışma başvurusu", baslangic: saat(22, 20), bitis: saat(23, 10) },
  ];
  const ek: Record<string, Partial<NehirOgesi>> = {
    yol: { sabit: true },
    ders: { sabit: true, alt: "Yol 07:55'te başlar" },
    rapor: { alt: "Verimli saatin · son gün yarın" },
    market: { alt: "Ortak · Esma ile" },
    fatura: { oneri: true, baslik: "12 dk boşluk", alt: "faturayı öde" },
    vardiya: { sabit: true, alt: "22:00'ye kadar" },
    basvuru: { alt: "son gün yarın · hazırlık 2/3" },
  };
  return {
    simdi: saat(12, 43),
    halka,
    nehir: halka.filter((b) => b.id !== "uyku").map((b): NehirOgesi => ({ ...b, ...ek[b.id] })),
    aktif: { baslik: "Rapor yazımı", bitis: saat(13, 7) },
    oturumlar: [1, 3, 5].map((g) => ({ gun: saat(0, 0, g), baslangic: saat(18, 0, g), bitis: saat(19, 0, g) })),
  };
}

export default function Onizleme() {
  // Tarihler yalnızca tarayıcıda üretilir (sunucu saatiyle uyuşmazlık olmasın)
  const [veri, setVeri] = useState<ReturnType<typeof ornekVeri> | null>(null);
  const [sekme, setSekme] = useState<Sekme>("bugun");
  const [ekle, setEkle] = useState(false);
  const [yazi, setYazi] = useState("yarışma başvurusu son gün 20 aralık 3 sa");
  const [durum, setDurum] = useState("Halkada bir dilim seç.");
  useEffect(() => setVeri(ornekVeri()), []);
  if (!veri) return null;

  const vurgular = ["son gün 20 aralık", "3 sa"].flatMap((k) => {
    const bas = yazi.indexOf(k);
    return bas < 0 ? [] : [{ bas, son: bas + k.length }];
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Renk teması:</span>
        {TEMALAR.map((t) => (
          <button key={t} type="button" className="btn-ghost" onClick={() => document.documentElement.setAttribute("data-theme", t)}>
            {t}
          </button>
        ))}
      </div>
      <p className="muted text-sm" role="status">{durum}</p>

      <div className="flex flex-wrap items-start justify-center gap-6">
        {(["koyu", "acik"] as const).map((mod) => (
          <div key={mod} className={`aurora aurora-${mod} w-full max-w-[390px] space-y-3 rounded-[32px] p-4`}>
            <div className="text-xl font-extrabold tracking-tight">Günaydın Melih</div>
            <RiskRozeti
              seviye="sikisik"
              metin="Rapor uzarsa vardiyaya 10 dk kalıyor"
              eylem={{ etiket: "20 dk tampon ekle", onClick: () => setDurum("Tampon eklendi") }}
            />
            <GunHalkasi bloklar={veri.halka} simdi={veri.simdi} aktif={veri.aktif} onSec={(id) => setDurum(`Seçilen: ${id}`)} />
            <Bento
              ogeler={[
                { id: "odak", etiket: "Odak", deger: "52 / 150 dk" },
                { id: "seri", etiket: "Seri", deger: "🔥 15 gün" },
                { id: "siradaki", etiket: "Sıradaki · 13:40", deger: "Market (Esma ile)", ikon: "🛒", genis: true },
              ]}
            />
            <RiskRozeti seviye="rahat" metin="Her şey son günden önce bitiyor" />
            <RiskRozeti seviye="yetismez" metin="Yarışma hazırlığı için 1 saat eksik" />
            <ZamanNehri ogeler={veri.nehir} simdi={veri.simdi} enerji={ENERJI} />
            <div className="pt-6">
              <AltSekmeler aktif={sekme} onSec={setSekme} onEkle={() => setEkle(true)} />
            </div>
          </div>
        ))}
      </div>

      <EkleSayfasi
        acik={ekle}
        onKapat={() => setEkle(false)}
        deger={yazi}
        onDegistir={setYazi}
        onPlanla={() => setEkle(false)}
        onTakvimeEkle={() => setEkle(false)}
        slotMikrofon={<button type="button" className="ekle-kapat" aria-label="Sesle yaz">🎤</button>}
        anlasilan={[
          { id: "tur", etiket: "Yarışma", tur: "tur" },
          { id: "tarih", etiket: "20 Ara", tur: "tarih" },
          { id: "sure", etiket: "3 sa", tur: "sure" },
          { id: "oturum", etiket: "3 oturum", tur: "oturum" },
        ]}
        vurgular={vurgular}
        oturumlar={veri.oturumlar}
        not="Son günden 1 gün önce biter · risk: ☀️ rahat"
      />
    </div>
  );
}
