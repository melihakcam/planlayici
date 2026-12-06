"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import VardiyaEkle from "@/components/VardiyaEkle";
import { emitChanged, toast } from "@/components/toast";
import { api, useApi, WEEKDAYS_SHORT } from "@/lib/client";
import type { Course } from "@/lib/courses";
import type { Settings } from "@/lib/settings";

const VARSAYILAN_UYKU = { bedtime: "23:30", wake: "08:00" };
const ATLA_ANAHTARI = "planlayici:kurulum-atlandi";
const GUNLER = [1, 2, 3, 4, 5, 6, 0];

/** Programım hiç doldurulmamış mı: uyku varsayılan, ders/vardiya yok, yol 0, şehir yok */
export function programBos(s: Settings, dersSayisi: number) {
  const d = VARSAYILAN_UYKU;
  return (
    s.sleep.bedtime === d.bedtime &&
    s.sleep.wake === d.wake &&
    dersSayisi === 0 &&
    !s.jobBlock &&
    s.shifts.length === 0 &&
    !s.travelWorkMin &&
    !s.travelSchoolMin &&
    !s.city
  );
}

const atlandiMi = () => {
  try {
    return localStorage.getItem(ATLA_ANAHTARI) === "1";
  } catch {
    return false;
  }
};

/** Programım boşken ilk açılışta çıkan dört adımlı kurulum: uyku, dersler, vardiya, yol ve şehir. */
export default function IlkKurulum() {
  const settings = useApi<Settings>("/api/settings");
  const courses = useApi<Course[]>("/api/courses");
  const [acik, setAcik] = useState(false);
  const [adim, setAdim] = useState(0);
  const [bed, setBed] = useState(VARSAYILAN_UYKU.bedtime);
  const [wake, setWake] = useState(VARSAYILAN_UYKU.wake);
  const [yolOkul, setYolOkul] = useState("");
  const [yolIs, setYolIs] = useState("");
  const [sehir, setSehir] = useState("");
  const [ders, setDers] = useState({ name: "", weekday: 1, start_time: "09:00", end_time: "10:30" });
  const [eklenen, setEklenen] = useState<string[]>([]);

  useEffect(() => {
    if (settings.data && courses.data && !atlandiMi() && programBos(settings.data, courses.data.length)) setAcik(true);
  }, [settings.data, courses.data]);

  if (!acik) return null;

  const atla = () => {
    try {
      localStorage.setItem(ATLA_ANAHTARI, "1");
    } catch {}
    setAcik(false);
    window.dispatchEvent(new Event("planlayici:kurulum"));
  };
  const hata = (e: unknown) => toast((e as Error).message, "error");
  const kaydet = async (body: Partial<Settings>) => {
    try {
      await api("/api/settings", { method: "PUT", body });
      emitChanged();
      return true;
    } catch (e) {
      hata(e);
      return false;
    }
  };
  const dersEkle = async () => {
    if (!ders.name.trim() || ders.end_time <= ders.start_time) return toast("Ders adı ve saatleri kontrol et", "error");
    try {
      await api("/api/courses", { body: ders });
      setEklenen((l) => [...l, `${WEEKDAYS_SHORT[ders.weekday]} ${ders.start_time} · ${ders.name.trim()}`]);
      setDers({ ...ders, name: "" });
      emitChanged();
    } catch (e) {
      hata(e);
    }
  };

  const ilerle = async () => {
    if (adim === 0 && !(await kaydet({ sleep: { bedtime: bed, wake } }))) return;
    if (adim === 3) {
      const ok = await kaydet({ travelSchoolMin: Number(yolOkul) || 0, travelWorkMin: Number(yolIs) || 0, city: sehir });
      if (!ok) return;
      try {
        localStorage.setItem(ATLA_ANAHTARI, "1");
      } catch {}
      toast("Programın kaydedildi", "success");
      setAcik(false);
      window.dispatchEvent(new Event("planlayici:kurulum"));
      return;
    }
    setAdim(adim + 1);
  };

  const BASLIK = ["Uyku saatlerin", "Derslerin", "Vardiyaların", "Yol ve şehir"];
  return (
    <Modal open onClose={atla} title={`Kurulum ${adim + 1}/4 · ${BASLIK[adim]}`}>
      <div className="space-y-4">
        {adim === 0 && (
          <div className="grid grid-cols-2 gap-3">
            <label>
              <span className="label">Yatış saati</span>
              <input type="time" className="input min-h-11" value={bed} onChange={(e) => setBed(e.target.value)} />
            </label>
            <label>
              <span className="label">Uyanma saati</span>
              <input type="time" className="input min-h-11" value={wake} onChange={(e) => setWake(e.target.value)} />
            </label>
            <p className="muted col-span-2 text-sm">Plan bu saatlerin dışına iş koymaz.</p>
          </div>
        )}
        {adim === 1 && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Ders günü">
              {GUNLER.map((g) => (
                <button key={g} type="button" aria-pressed={ders.weekday === g} className={`min-h-11 min-w-11 ${ders.weekday === g ? "btn-primary" : "btn-ghost"}`} onClick={() => setDers({ ...ders, weekday: g })}>
                  {WEEKDAYS_SHORT[g]}
                </button>
              ))}
            </div>
            <input className="input min-h-11" placeholder="Ders adı" value={ders.name} onChange={(e) => setDers({ ...ders, name: e.target.value })} />
            <div className="flex flex-wrap items-center gap-2">
              <input type="time" className="input min-h-11 w-28" aria-label="Ders başlangıcı" value={ders.start_time} onChange={(e) => setDers({ ...ders, start_time: e.target.value })} />
              <span className="muted">–</span>
              <input type="time" className="input min-h-11 w-28" aria-label="Ders bitişi" value={ders.end_time} onChange={(e) => setDers({ ...ders, end_time: e.target.value })} />
              <button type="button" className="btn-ghost min-h-11" onClick={dersEkle}>
                Dersi ekle
              </button>
            </div>
            {eklenen.map((e) => (
              <p key={e} className="text-sm">{e}</p>
            ))}
            <p className="muted text-sm">
              Dönem tarihleri ve sınav haftaları için <Link href="/ders-programi" className="underline" onClick={atla}>ders programı</Link> sayfasına bakabilirsin.
            </p>
          </div>
        )}
        {adim === 2 && (
          <div className="space-y-2">
            <p className="muted text-sm">Çalışıyorsan bir vardiya ekle; düzenli iş saatleri için Programım sayfasını kullan.</p>
            <VardiyaEkle onEklendi={() => toast("Vardiya eklendi; devam edebilirsin", "info")} />
          </div>
        )}
        {adim === 3 && (
          <div className="grid grid-cols-2 gap-3">
            <label>
              <span className="label">Okula yol (dk)</span>
              <input type="number" className="input min-h-11" min={0} max={180} value={yolOkul} onChange={(e) => setYolOkul(e.target.value)} />
            </label>
            <label>
              <span className="label">İşe yol (dk)</span>
              <input type="number" className="input min-h-11" min={0} max={180} value={yolIs} onChange={(e) => setYolIs(e.target.value)} />
            </label>
            <label className="col-span-2">
              <span className="label">Şehir (çıkış saatinde yağış uyarısı için)</span>
              <input className="input min-h-11" placeholder="ör. Ankara" value={sehir} onChange={(e) => setSehir(e.target.value)} />
            </label>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className="btn-ghost min-h-11" onClick={atla}>
            Şimdilik atla
          </button>
          <div className="flex gap-2">
            {adim > 0 && (
              <button type="button" className="btn-ghost min-h-11" onClick={() => setAdim(adim - 1)}>
                Geri
              </button>
            )}
            <button type="button" className="btn-primary min-h-11" onClick={ilerle}>
              {adim === 3 ? "Bitir" : "Devam"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
