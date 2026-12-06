"use client";

import { useEffect, useMemo, useState } from "react";
import EkleSayfasi, { type AnlasilanCipi, type Oturum } from "@/components/yeni/EkleSayfasi";
import SesleYaz from "@/components/SesleYaz";
import { capture } from "@/lib/capture";
import { addDays, api, fmtMinutes, parseYmd, relDay, useApi, ymd } from "@/lib/client";
import { geriyeDagit, oturumSureleri } from "@/lib/engine/geriye";
import { kisiEtiketi, kisiSonucu, listeCozumle, type KisiSecimi } from "@/lib/ekle-duzelt";
import { anla } from "@/lib/hizli";
import type { LinkInfo } from "@/lib/oneri";
import type { Project, Task } from "@/lib/types";
import type { User } from "@/lib/users";
import { emitChanged, toast } from "./toast";

const TUR = { basvuru: "Başvuru", sinav: "Sınav", teslim: "Ödev teslimi" } as const;
type Tur = "gorev" | "etkinlik" | "basvuru" | "sinav" | "teslim";
const TUR_AD: Record<Tur, string> = { gorev: "Görev", etkinlik: "Etkinlik", basvuru: "Yarışma", sinav: "Sınav", teslim: "Ödev" };
const TEKRAR_AD = { daily: "Her gün", weekly: "Her hafta", monthly: "Her ay" } as const;
const SURELER = [15, 30, 45, 60, 90, 120, 180, 240];
/** Ekle sayfasını saat, gün ve Ortak seçili açmak için */
export type OnDoldur = { saat?: string; gun?: string; ortak?: boolean };
const tr = (s: string) => s.toLocaleLowerCase("tr");

export default function HizliEkle({ acik, onKapat, etkinlik, on }: { acik: boolean; onKapat: () => void; etkinlik?: boolean; on?: OnDoldur }) {
  const [metin, setMetin] = useState("");
  const [ara, setAra] = useState("");
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [bolum, setBolum] = useState("");
  const [saat, setSaat] = useState("");
  const [ders, setDers] = useState("");
  const [mesgul, setMesgul] = useState(false);
  const dersler = useApi<{ id: string; name: string }[]>("/api/courses");
  const listeler = useApi<Project[]>("/api/projects?fikirler=1");
  const [secili, setSecili] = useState<string | null>(null);
  const [turOv, setTurOv] = useState<Tur | null>(null);
  const [tarihOv, setTarihOv] = useState<string | null | undefined>(undefined);
  const [saatOv, setSaatOv] = useState<string | null | undefined>(undefined);
  const [sureOv, setSureOv] = useState<number | null>(null);
  const [oncelikOv, setOncelikOv] = useState<number | null | undefined>(undefined);
  const [listeOv, setListeOv] = useState<string | null | undefined>(undefined);
  const [tekrarOv, setTekrarOv] = useState<"daily" | "weekly" | "monthly" | null | undefined>(undefined);
  const [ortak, setOrtak] = useState(false);
  const [kisiOv, setKisiOv] = useState<KisiSecimi | undefined>(undefined);

  useEffect(() => {
    if (!acik || !on) return;
    if (on.saat) setSaatOv(on.saat);
    if (on.gun) setTarihOv(on.gun);
    if (on.ortak) setOrtak(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acik]);

  const tamMetin = ara ? `${metin} ${ara}`.trim() : metin;
  const a0 = useMemo(() => anla(tamMetin, info), [tamMetin, info]);
  // Dokunarak düzeltilen değerler anlaşılanın önüne geçer
  const tarih = tarihOv === undefined ? a0.date : tarihOv;
  const zaman = saatOv === undefined ? a0.time : saatOv;
  const oncelik = oncelikOv === undefined ? a0.priority : oncelikOv;
  const proje = listeOv === undefined ? a0.project : listeOv;
  const tekrar = tekrarOv === undefined ? a0.repeat : tekrarOv;
  const tur: Tur = turOv ?? (a0.kind ?? (zaman && !a0.kind ? "etkinlik" : a0.hedef === "etkinlik" || etkinlik ? "etkinlik" : "gorev"));
  const kind = tur === "basvuru" || tur === "sinav" || tur === "teslim" ? (tarih ? tur : null) : null;
  const a = useMemo(() => ({ ...a0, date: tarih, time: zaman, priority: oncelik, project: proje, repeat: tekrar, kind, hedef: tur === "etkinlik" ? ("etkinlik" as const) : ("gorev" as const) }), [a0, tarih, zaman, oncelik, proje, tekrar, kind, tur]);
  const sure = saat ? Math.max(5, Math.round(Number(saat) * 60)) : (sureOv ?? a0.duration);

  useEffect(() => {
    setInfo(null);
    if (!a.url) return;
    const t = setTimeout(() => {
      api<{ info: LinkInfo | null }>("/api/onizle", { body: { url: a.url } })
        .then((r) => setInfo(r.info))
        .catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [a.url]);

  // Haftalık mini grafik için kaba yerleşim: bugünden son güne kadar akşam saatleri
  const oturumlar: Oturum[] = useMemo(() => {
    if (!a.kind || !a.date) return [];
    const slots = [];
    for (let d = parseYmd(ymd(new Date())), i = 0; ymd(d) <= a.date && i < 60; d = addDays(d, 1), i++) {
      slots.push({ start: new Date(d).setHours(18, 0, 0, 0), end: new Date(d).setHours(22, 0, 0, 0) });
    }
    const spec = oturumSureleri(sure, { bolum: Number(bolum) || null, tekrar: a.kind === "sinav" });
    return geriyeDagit({ slots, ...spec, sonTarih: a.date }).oturumlar.map((o) => ({
      gun: new Date(new Date(o.start).setHours(0, 0, 0, 0)),
      baslangic: new Date(o.start),
      bitis: new Date(o.end),
    }));
  }, [a.kind, a.date, sure, bolum]);

  const kisi = kisiSonucu(kisiOv, ortak, a0.assignee);
  const listeAdi = listeler.data?.find((p) => p.id === proje)?.name ?? proje;
  const cipler: AnlasilanCipi[] = tamMetin.trim() || ortak || kisiOv !== undefined || saatOv !== undefined || tarihOv !== undefined
    ? [
        // Son günlü türler tarih olmadan sıradan görev olarak kaydedilir; etiket bunu söyler
        { id: "tur", tur: "tur", etiket: tur !== "gorev" && tur !== "etkinlik" && !kind ? `${TUR_AD[tur]} · tarih seç` : TUR_AD[tur] },
        a.date
          ? { id: "tarih", tur: "tarih", etiket: `${a.kind ? "Son gün " : ""}${relDay(a.date)}` }
          : { id: "tarih", tur: "tarih", etiket: "Tarih", bos: true },
        a.time ? { id: "saat", tur: "saat", etiket: a.time } : { id: "saat", tur: "saat", etiket: "Saat", bos: true },
        { id: "sure", tur: "sure", etiket: fmtMinutes(sure) },
        a.priority && a.priority < 4 ? { id: "oncelik", tur: "oncelik", etiket: `Öncelik ${a.priority}` } : { id: "oncelik", tur: "oncelik", etiket: "Öncelik", bos: true },
        a.project ? { id: "liste", tur: "liste", etiket: listeAdi ?? a.project } : { id: "liste", tur: "liste", etiket: "Liste", bos: true },
        a.repeat ? { id: "tekrar", tur: "tekrar", etiket: TEKRAR_AD[a.repeat] } : { id: "tekrar", tur: "tekrar", etiket: "Tekrar", bos: true },
        { id: "kisi", tur: "kisi" as const, etiket: kisiEtiketi(kisi) },
        ...(oturumlar.length ? [{ id: "oturum", tur: "oturum" as const, etiket: `${oturumlar.length} oturum` }] : []),
      ]
    : [];

  const secenekler = (ortakDeger: number | string | null, hepsi: { d: number | string | null; ad: string }[], uygula: (d: never) => void) => (
    <>
      {hepsi.map((h) => (
        <button key={String(h.d)} type="button" aria-pressed={ortakDeger === h.d} onClick={() => uygula(h.d as never)}>
          {h.ad}
        </button>
      ))}
    </>
  );
  const duzeltici =
    secili === "tur" ? (
      secenekler(tur, (Object.keys(TUR_AD) as Tur[]).map((k) => ({ d: k, ad: TUR_AD[k] })), (d: Tur) => setTurOv(d))
    ) : secili === "tarih" ? (
      <>
        <input type="date" aria-label="Tarih" value={a.date ?? ""} onChange={(e) => setTarihOv(e.target.value || null)} />
        <button type="button" onClick={() => setTarihOv(null)}>Tarihsiz</button>
      </>
    ) : secili === "saat" ? (
      <>
        <input type="time" aria-label="Saat" value={a.time ?? ""} onChange={(e) => setSaatOv(e.target.value || null)} />
        <button type="button" onClick={() => setSaatOv(null)}>Saatsiz</button>
      </>
    ) : secili === "sure" ? (
      secenekler(sure, SURELER.map((d) => ({ d, ad: fmtMinutes(d) })), (d: number) => { setSaat(""); setSureOv(d); })
    ) : secili === "oncelik" ? (
      secenekler(a.priority ?? 4, [{ d: 1, ad: "1 · Acil" }, { d: 2, ad: "2" }, { d: 3, ad: "3" }, { d: 4, ad: "Yok" }], (d: number) => setOncelikOv(d === 4 ? null : d))
    ) : secili === "liste" ? (
      <select aria-label="Liste" value={listeler.data?.find((p) => p.id === a.project)?.id ?? ""} onChange={(e) => setListeOv(e.target.value || null)}>
        <option value="">Yok</option>
        {(listeler.data ?? []).map((p) => (
          <option key={p.id} value={p.id}>{p.name}</option>
        ))}
      </select>
    ) : secili === "tekrar" ? (
      secenekler(a.repeat ?? "", [{ d: "", ad: "Yok" }, { d: "daily", ad: "Her gün" }, { d: "weekly", ad: "Her hafta" }, { d: "monthly", ad: "Her ay" }], (d: string) => setTekrarOv(d === "" ? null : (d as "daily"))) 
    ) : secili === "kisi" ? (
      secenekler(kisi.ortak ? "ortak" : "benim", [{ d: "benim", ad: "Benim" }, { d: "ortak", ad: "Ortak" }], (d: KisiSecimi) => setKisiOv(d))
    ) : null;

  const bitir = (mesaj: string) => {
    toast(mesaj, "success");
    setMetin("");
    setAra("");
    setBolum("");
    setSaat("");
    setDers("");
    setSecili(null);
    setTurOv(null);
    setTarihOv(undefined);
    setSaatOv(undefined);
    setSureOv(null);
    setOncelikOv(undefined);
    setListeOv(undefined);
    setTekrarOv(undefined);
    setOrtak(false);
    setKisiOv(undefined);
    emitChanged();
    onKapat();
  };
  const calistir = async (fn: () => Promise<void>) => {
    if (mesgul) return;
    setMesgul(true);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setMesgul(false);
    }
  };

  const gorevEkle = (planla: boolean) =>
    calistir(async () => {
      // Etikette görünen liste ve kişi gönderilir (seçicideki listeler fikir listelerini de içerir)
      let projectId: string | null = null;
      const liste = listeCozumle(await api<Project[]>("/api/projects?fikirler=1"), a.project);
      if (liste) projectId = "id" in liste ? liste.id : (await api<Project>("/api/projects", { body: { name: liste.yeniAd, color: "#6366f1" } })).id;
      if (kisi.ortak && !projectId) projectId = (listeler.data ?? []).find((x) => x.shared)?.id ?? null;
      let assignee: string | null = kisi.ortak ? "ikimiz" : null;
      if (kisi.ad) {
        const who = await api<{ users: User[] }>("/api/kullanicilar");
        assignee = who.users.find((u) => tr(u.display_name) === tr(kisi.ad!) || tr(u.username) === tr(kisi.ad!))?.id ?? null;
      }
      const task = await api<Task>("/api/tasks", {
        body: {
          title: a.title || tamMetin,
          notes: a.url ?? "",
          due: a.date,
          duration_min: sure,
          priority: a.priority ?? 4,
          project_id: projectId,
          assignee,
          repeat: a.repeat,
          kind: a.kind,
          units: Number(bolum) || null,
          course_id: ders || null,
          // Son tarihi olan iş 0 olsa da plan kuyruğuna girer
          auto_queue: planla ? 1 : 0,
        },
      });
      if (!planla) return bitir(`"${task.title}" görevlere eklendi`);
      const r = await api<{ planned: unknown[]; unplanned: { reason: string }[] }>("/api/schedule", { body: { taskIds: [task.id] } });
      const eksik = r.unplanned[0] ? ` · ${r.unplanned[0].reason}` : "";
      bitir(`"${task.title}" eklendi, ${r.planned.length} blok planlandı${eksik}`);
    });

  const takvimeEkle = () =>
    calistir(async () => {
      const gun = a.date ?? ymd(new Date());
      const title = a.title || tamMetin;
      const start = a.time ? new Date(`${gun}T${a.time}:00`) : null;
      await api("/api/events", {
        body: start
          ? { title, description: a.url ?? "", start: start.toISOString(), end: new Date(start.getTime() + sure * 60_000).toISOString() }
          : { title, description: a.url ?? "", allDay: true, start: gun, end: ymd(addDays(parseYmd(gun), 1)) },
      });
      bitir(`"${title}" takvime eklendi`);
    });

  const gelenKutusu = () =>
    calistir(async () => {
      capture(tamMetin);
      bitir("Gelen kutusuna eklendi");
    });

  return (
    <EkleSayfasi
      acik={acik}
      onKapat={onKapat}
      deger={tamMetin}
      onDegistir={(v) => {
        setAra("");
        setMetin(v);
      }}
      onPlanla={() => gorevEkle(true)}
      onTakvimeEkle={takvimeEkle}
      takvimOncelikli={a.hedef === "etkinlik"}
      seciliCip={secili}
      onCipSec={setSecili}
      duzeltici={duzeltici}
      slotMikrofon={
        <SesleYaz
          onText={(t, final) => {
            if (final) {
              setMetin((m) => `${m} ${t}`.trim());
              setAra("");
            } else setAra(t);
          }}
        />
      }
      anlasilan={cipler}
      vurgular={a.vurgular}
      oturumlar={oturumlar}
      not={oturumlar.length ? "Hazırlık son günden bir gün önce biter." : undefined}
      ek={
        <>
          {a.kind && (
            <div className="ekle-alanlar">
              <label>
                Toplam süre (sa)
                <input type="number" min={0.25} step={0.25} value={saat} placeholder={String(a.duration / 60)} onChange={(e) => setSaat(e.target.value)} />
              </label>
              {a.kind !== "basvuru" && (
                <>
                  <label>
                    Konu / bölüm
                    <input type="number" min={1} max={100} value={bolum} onChange={(e) => setBolum(e.target.value)} />
                  </label>
                  <label>
                    Ders
                    <select value={ders} onChange={(e) => setDers(e.target.value)}>
                      <option value="">Yok</option>
                      {(dersler.data ?? []).map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
            </div>
          )}
          <div className="ekle-ikincil">
            <button type="button" onClick={() => gorevEkle(false)} disabled={!tamMetin.trim()}>
              Yalnız görev yap
            </button>
            <button type="button" onClick={gelenKutusu} disabled={!tamMetin.trim()}>
              Not / Gelen&apos;e at
            </button>
          </div>
        </>
      }
    />
  );
}
