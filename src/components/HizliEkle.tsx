"use client";

import { useEffect, useMemo, useState } from "react";
import EkleSayfasi, { type AnlasilanCipi, type Oturum } from "@/components/yeni/EkleSayfasi";
import SesleYaz from "@/components/SesleYaz";
import { capture } from "@/lib/capture";
import { addDays, api, parseYmd, relDay, useApi, ymd } from "@/lib/client";
import { geriyeDagit, oturumSureleri } from "@/lib/engine/geriye";
import { anla } from "@/lib/hizli";
import type { LinkInfo } from "@/lib/oneri";
import type { Project, Task } from "@/lib/types";
import type { User } from "@/lib/users";
import { emitChanged, toast } from "./toast";

const TUR = { basvuru: "Başvuru", sinav: "Sınav", teslim: "Ödev teslimi" } as const;
const tr = (s: string) => s.toLocaleLowerCase("tr");

export default function HizliEkle({ acik, onKapat, etkinlik }: { acik: boolean; onKapat: () => void; etkinlik?: boolean }) {
  const [metin, setMetin] = useState("");
  const [ara, setAra] = useState("");
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [bolum, setBolum] = useState("");
  const [saat, setSaat] = useState("");
  const [ders, setDers] = useState("");
  const [mesgul, setMesgul] = useState(false);
  const dersler = useApi<{ id: string; name: string }[]>("/api/courses");

  const tamMetin = ara ? `${metin} ${ara}`.trim() : metin;
  const a = useMemo(() => anla(tamMetin, info), [tamMetin, info]);
  const sure = saat ? Math.max(5, Math.round(Number(saat) * 60)) : a.duration;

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

  const cipler: AnlasilanCipi[] = tamMetin.trim()
    ? [
        { tur: "tur", etiket: a.kind ? TUR[a.kind] : a.hedef === "etkinlik" || etkinlik ? "Etkinlik" : "Görev" },
        ...(a.date ? [{ tur: "tarih" as const, etiket: `${a.kind ? "Son gün " : ""}${relDay(a.date)}${a.time ? ` ${a.time}` : ""}` }] : []),
        ...(!a.date && a.time ? [{ tur: "tarih" as const, etiket: a.time }] : []),
        { tur: "sure", etiket: `${sure} dk` },
        ...(a.priority ? [{ tur: "diger" as const, etiket: `Öncelik ${a.priority}` }] : []),
        ...(a.project ? [{ tur: "diger" as const, etiket: `#${a.project}` }] : []),
        ...(a.assignee ? [{ tur: "kisi" as const, etiket: a.assignee }] : []),
        ...(oturumlar.length ? [{ tur: "oturum" as const, etiket: `${oturumlar.length} oturum` }] : []),
      ]
    : [];

  const bitir = (mesaj: string) => {
    toast(mesaj, "success");
    setMetin("");
    setAra("");
    setBolum("");
    setSaat("");
    setDers("");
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
      let projectId: string | null = null;
      if (a.project) {
        const list = await api<Project[]>("/api/projects");
        projectId =
          list.find((x) => tr(x.name) === tr(a.project!))?.id ??
          (await api<Project>("/api/projects", { body: { name: a.project, color: "#6366f1" } })).id;
      }
      let assignee: string | null = a.assignee === "ikimiz" ? "ikimiz" : null;
      if (a.assignee && !assignee) {
        const who = await api<{ users: User[] }>("/api/kullanicilar");
        assignee = who.users.find((u) => tr(u.display_name) === tr(a.assignee!) || tr(u.username) === tr(a.assignee!))?.id ?? null;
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
      takvimOncelikli={etkinlik || a.hedef === "etkinlik"}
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
