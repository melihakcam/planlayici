"use client";

import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import OrtakBosZaman from "@/components/OrtakBosZaman";
import VardiyaEkle from "@/components/VardiyaEkle";
import { emitChanged, toast } from "@/components/toast";
import { addDays, api, relDay, useApi, WEEKDAYS_SHORT, ymd } from "@/lib/client";
import { siraliKaydedici } from "@/lib/otokayit";
import type { Course } from "@/lib/courses";
import type { BlokTuru, Sablon, SablonBlok } from "@/lib/engine/sablon";
import type { Settings } from "@/lib/settings";

type Templates = { templates: Sablon[]; days: { date: string; name: string }[] };
type Form = Pick<Settings, "sleep" | "jobBlock" | "shifts" | "travelWorkMin" | "travelSchoolMin" | "city" | "cityPos">;
type Draft = { id?: string; name: string; blocks: SablonBlok[]; capacity: string; deepStart: string; deepHours: string };

const KINDS: Record<BlokTuru, string> = { yol: "Yol", vardiya: "Vardiya", ders: "Ders", yemek: "Yemek", diger: "Diğer" };
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

const toDraft = (t?: Sablon): Draft => ({
  id: t && !t.id.startsWith("hazir:") ? t.id : undefined,
  name: t ? (t.id.startsWith("hazir:") ? `${t.name} (benim)` : t.name) : "",
  blocks: t?.blocks.map((b) => ({ ...b })) ?? [],
  capacity: t?.capacityMin == null ? "" : String(t.capacityMin),
  deepStart: t?.deep[0] ? String(t.deep[0].startHour) : "",
  deepHours: t?.deep[0] ? String(t.deep[0].hours) : "",
});

const pickForm = (s: Settings): Form => ({
  sleep: s.sleep,
  jobBlock: s.jobBlock,
  shifts: s.shifts,
  travelWorkMin: s.travelWorkMin,
  travelSchoolMin: s.travelSchoolMin,
  city: s.city,
  cityPos: s.cityPos,
});

/** Programım: ders programı, vardiyalar, yol, uyku ve gün şablonları tek yerde. */
export default function ProgramPage() {
  const settings = useApi<Settings>("/api/settings");
  const courses = useApi<Course[]>("/api/courses");
  const data = useApi<Templates>("/api/sablonlar");
  const [form, setForm] = useState<Form | null>(null);
  const [date, setDate] = useState(() => ymd(new Date()));
  const [draft, setDraft] = useState<Draft | null>(null);

  // Alanlar değişince kendiliğinden kaydedilir; şehir konumu sunucudan gelir, karşılaştırmaya girmez
  const sig = (f: Form) => JSON.stringify({ ...f, cityPos: null });
  const kayitli = useRef("");
  // Sunucudan gelen değer, kaydedilmemiş bir düzenlemenin üstüne yazılmaz
  const formRef = useRef(form);
  formRef.current = form;
  useEffect(() => {
    if (!settings.data) return;
    const f = formRef.current;
    if (f && (sig(f) !== kayitli.current || kaydedici.current.mesgul())) return;
    const yeni = pickForm(settings.data);
    kayitli.current = sig(yeni);
    setForm(yeni);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.data]);

  const set = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f));
  const fail = (e: unknown) => toast((e as Error).message, "error");

  // İstekler sırayla gider; yavaş dönen eski kayıt yeni değerin üstüne yazamaz (bkz. siraliKaydedici)
  const kaydedici = useRef(
    siraliKaydedici<Form>(async (deger) => {
      const s = await api<Settings>("/api/settings", { method: "PUT", body: deger });
      kayitli.current = sig(deger);
      setForm((f) => (f ? { ...f, cityPos: s.cityPos } : f));
      toast(s.city && !s.cityPos ? "Kaydedildi, ama şehrin konumu bulunamadı" : "Kaydedildi", s.city && !s.cityPos ? "error" : "success");
      emitChanged();
    }, fail),
  );
  useEffect(() => {
    if (!form || sig(form) === kayitli.current) return;
    const zamanlayici = setTimeout(() => kaydedici.current.iste(form), 800);
    return () => clearTimeout(zamanlayici);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  const send = async (body: Record<string, unknown>) => {
    const r = await api<{ name?: string; conflicts?: number }>("/api/sablonlar", { body });
    await data.reload();
    emitChanged();
    return r;
  };

  const apply = async (t: Sablon) => {
    try {
      const r = await send({ action: "apply", date, templateId: t.id });
      toast(
        r.conflicts ? `${t.name} uygulandı. ${r.conflicts} planlı blok çakışıyor; yeniden plan önerisi Bugün ekranında.` : `${t.name} uygulandı: ${relDay(date)}`,
        r.conflicts ? "info" : "success",
      );
    } catch (e) {
      fail(e);
    }
  };

  const saveDraft = async () => {
    if (!draft) return;
    try {
      await send({
        action: "save",
        id: draft.id,
        name: draft.name,
        content: {
          blocks: draft.blocks,
          capacityMin: draft.capacity === "" ? null : Number(draft.capacity),
          deep: draft.deepStart === "" ? [] : [{ startHour: Number(draft.deepStart), hours: Number(draft.deepHours) || 2 }],
        },
      });
      setDraft(null);
      toast("Şablon kaydedildi", "success");
    } catch (e) {
      fail(e);
    }
  };

  const setBlock = (i: number, p: Partial<SablonBlok>) => draft && setDraft({ ...draft, blocks: draft.blocks.map((b, j) => (j === i ? { ...b, ...p } : b)) });

  const list = [...(courses.data ?? [])].sort((a, b) => DAY_ORDER.indexOf(a.weekday) - DAY_ORDER.indexOf(b.weekday) || a.start_time.localeCompare(b.start_time));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Programım</h1>

      <section className="card space-y-3">
        <h2 className="font-semibold">Gün şablonu uygula</h2>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-ghost" onClick={() => setDate(ymd(new Date()))}>
            Bugün
          </button>
          <button type="button" className="btn-ghost" onClick={() => setDate(ymd(addDays(new Date(), 1)))}>
            Yarın
          </button>
          <input type="date" className="input w-44" aria-label="Şablonun uygulanacağı gün" value={date} min={ymd(new Date())} onChange={(e) => setDate(e.target.value)} />
        </div>
        <ul className="space-y-2">
          {(data.data?.templates ?? []).map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-theme p-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t.name}</p>
                <p className="muted text-sm">
                  {t.blocks.map((b) => `${KINDS[b.kind]} ${b.start}–${b.end}`).join(" · ") || "Sabit blok yok"}
                  {t.capacityMin != null && ` · en çok ${t.capacityMin} dk iş`}
                  {t.deep[0] && ` · derin iş ${t.deep[0].startHour}:00'dan ${t.deep[0].hours} sa`}
                </p>
              </div>
              <button type="button" className="btn-primary" onClick={() => apply(t)}>
                Uygula
              </button>
              <button type="button" className="btn-ghost" onClick={() => setDraft(toDraft(t))}>
                {t.id.startsWith("hazir:") ? "Kopyala" : "Düzenle"}
              </button>
              {!t.id.startsWith("hazir:") && (
                <button type="button" className="btn-danger h-11 w-11 p-0" aria-label={`${t.name} şablonunu sil`} onClick={() => confirm(`"${t.name}" silinsin mi?`) && send({ action: "delete", id: t.id }).catch(fail)}>
                  <Trash2 size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
        {!draft && (
          <button type="button" className="btn-ghost" onClick={() => setDraft(toDraft())}>
            <Plus size={16} /> Yeni şablon
          </button>
        )}
        {draft && (
          <div className="space-y-2 rounded-xl border border-theme p-3">
            <input className="input" placeholder="Şablon adı" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            {draft.blocks.map((b, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <select className="input w-32" aria-label="Blok türü" value={b.kind} onChange={(e) => setBlock(i, { kind: e.target.value as BlokTuru })}>
                  {Object.entries(KINDS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <input type="time" className="input w-28" aria-label="Başlangıç" value={b.start} onChange={(e) => setBlock(i, { start: e.target.value })} />
                <input type="time" className="input w-28" aria-label="Bitiş" value={b.end} onChange={(e) => setBlock(i, { end: e.target.value })} />
                <button type="button" className="btn-danger h-11 w-11 p-0" aria-label="Bloğu sil" onClick={() => setDraft({ ...draft, blocks: draft.blocks.filter((_, j) => j !== i) })}>
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <button type="button" className="btn-ghost" onClick={() => setDraft({ ...draft, blocks: [...draft.blocks, { kind: "diger", start: "12:00", end: "13:00" }] })}>
              <Plus size={16} /> Sabit blok
            </button>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label className="text-sm">
                <span className="label">İş sınırı (dk, boş = ayarlar)</span>
                <input type="number" className="input" min={0} max={960} value={draft.capacity} onChange={(e) => setDraft({ ...draft, capacity: e.target.value })} />
              </label>
              <label className="text-sm">
                <span className="label">Derin iş başlangıç saati</span>
                <input type="number" className="input" min={0} max={23} value={draft.deepStart} onChange={(e) => setDraft({ ...draft, deepStart: e.target.value })} />
              </label>
              <label className="text-sm">
                <span className="label">Derin iş süresi (sa)</span>
                <input type="number" className="input" min={1} max={12} value={draft.deepHours} onChange={(e) => setDraft({ ...draft, deepHours: e.target.value })} />
              </label>
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn-primary" onClick={saveDraft} disabled={!draft.name.trim()}>
                Şablonu kaydet
              </button>
              <button type="button" className="btn-ghost" onClick={() => setDraft(null)}>
                Vazgeç
              </button>
            </div>
          </div>
        )}
        {(data.data?.days.length ?? 0) > 0 && (
          <div className="space-y-1">
            <p className="text-sm font-medium">Şablon uygulanan günler</p>
            {data.data!.days.map((d) => (
              <div key={d.date} className="flex items-center justify-between gap-2">
                <span className="text-sm">
                  {relDay(d.date)} · {d.name}
                </span>
                <button type="button" className="btn-ghost" onClick={() => send({ action: "clear", date: d.date }).catch(fail)}>
                  Kaldır
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Ders programı</h2>
          <Link href="/ders-programi" className="btn-ghost">
            Düzenle
          </Link>
        </div>
        {list.length === 0 && <p className="muted text-sm">Henüz ders eklenmedi.</p>}
        {list.map((c) => (
          <p key={c.id} className="text-sm">
            <span className="font-medium">{WEEKDAYS_SHORT[c.weekday]}</span> {c.start_time}–{c.end_time} · {c.name}
          </p>
        ))}
      </section>

      {form && (
        <section className="card space-y-4">
          <h2 className="font-semibold">Vardiya, yol ve uyku</h2>
          <div className="grid grid-cols-2 gap-3">
            <label>
              <span className="label">Okula yol (dk)</span>
              <input type="number" className="input" min={0} max={180} value={form.travelSchoolMin} onChange={(e) => set({ travelSchoolMin: Number(e.target.value) || 0 })} />
            </label>
            <label>
              <span className="label">İşe yol (dk)</span>
              <input type="number" className="input" min={0} max={180} value={form.travelWorkMin} onChange={(e) => set({ travelWorkMin: Number(e.target.value) || 0 })} />
            </label>
            <label>
              <span className="label">Yatış saati</span>
              <input type="time" className="input" value={form.sleep.bedtime} onChange={(e) => set({ sleep: { ...form.sleep, bedtime: e.target.value } })} />
            </label>
            <label>
              <span className="label">Uyanma saati</span>
              <input type="time" className="input" value={form.sleep.wake} onChange={(e) => set({ sleep: { ...form.sleep, wake: e.target.value } })} />
            </label>
          </div>
          <label className="block">
            <span className="label">Şehir (çıkış saatinde yağış uyarısı için)</span>
            <input className="input" placeholder="ör. Ankara" value={form.city} onChange={(e) => set({ city: e.target.value })} />
          </label>

          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={Boolean(form.jobBlock)} onChange={(e) => set({ jobBlock: e.target.checked ? { days: "12345", start: "09:00", end: "17:00" } : null })} />
            Her hafta tekrarlayan iş saatim var
          </label>
          {form.jobBlock && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {DAY_ORDER.map((d) => {
                  const on = form.jobBlock!.days.includes(String(d));
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      className={on ? "btn-primary px-3 py-1 text-sm" : "btn-ghost px-3 py-1 text-sm"}
                      onClick={() => set({ jobBlock: { ...form.jobBlock!, days: on ? form.jobBlock!.days.replace(String(d), "") : form.jobBlock!.days + d } })}
                    >
                      {WEEKDAYS_SHORT[d]}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2">
                <input type="time" className="input w-28" aria-label="İş başlangıcı" value={form.jobBlock.start} onChange={(e) => set({ jobBlock: { ...form.jobBlock!, start: e.target.value } })} />
                <span className="muted">–</span>
                <input type="time" className="input w-28" aria-label="İş bitişi" value={form.jobBlock.end} onChange={(e) => set({ jobBlock: { ...form.jobBlock!, end: e.target.value } })} />
              </div>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-sm font-medium">Tek seferlik vardiyalar</p>
            {form.shifts.map((v, i) => {
              const patch = (p: Partial<typeof v>) => set({ shifts: form.shifts.map((x, j) => (j === i ? { ...x, ...p } : x)) });
              return (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <input type="date" className="input w-40" aria-label="Vardiya günü" value={v.date} onChange={(e) => patch({ date: e.target.value })} />
                  <input type="time" className="input w-28" aria-label="Vardiya başlangıcı" value={v.start} onChange={(e) => patch({ start: e.target.value })} />
                  <input type="time" className="input w-28" aria-label="Vardiya bitişi" value={v.end} onChange={(e) => patch({ end: e.target.value })} />
                  <button type="button" className="btn-danger h-11 w-11 p-0" aria-label="Vardiyayı sil" onClick={() => set({ shifts: form.shifts.filter((_, j) => j !== i) })}>
                    <Trash2 size={16} />
                  </button>
                </div>
              );
            })}
            {/* Form da otomatik kaydedildiği için vardiya forma eklenir; ayrı istek formdaki listeyi ezmesin */}
            <VardiyaEkle ekle={(v) => set({ shifts: [...form.shifts, v] })} />
          </div>
        </section>
      )}

      <OrtakBosZaman />
    </div>
  );
}
