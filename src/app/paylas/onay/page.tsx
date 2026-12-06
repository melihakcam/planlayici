"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { toast } from "@/components/toast";
import { addDays, api, parseYmd, relDay, ymd } from "@/lib/client";
import { anla } from "@/lib/hizli";
import { composeShare, type LinkInfo } from "@/lib/oneri";

/** Paylaşım ekranı: algılanan başlık ve tarih, üç büyük düğme. Onaylanmadan hiçbir şey eklenmez. */
function Onay() {
  const q = useSearchParams();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const share = composeShare({ title: q.get("title") ?? "", text: q.get("text") ?? "", url: q.get("url") ?? "" });
  const url = share.url ?? /https?:\/\/\S+/i.exec(share.text)?.[0] ?? null;
  const metin = url && !share.text.includes(url) ? `${share.text} ${url}` : share.text;
  const a = useMemo(() => anla(metin, info), [metin, info]);

  useEffect(() => {
    if (url) api<{ info: LinkInfo | null }>("/api/onizle", { body: { url } }).then((r) => setInfo(r.info)).catch(() => {});
  }, [url]);

  const title = (a.title || share.text).slice(0, 200);
  const bos = !share.text && !url;

  const run = async (fn: () => Promise<unknown>, ok: string, next: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok, "success");
      router.replace(next);
    } catch (e) {
      toast((e as Error).message, "error");
      setBusy(false);
    }
  };
  const takvim = () => {
    const gun = a.date ?? ymd(new Date());
    const start = a.time ? new Date(`${gun}T${a.time}:00`) : null;
    return api("/api/events", {
      body: start
        ? { title, description: url ?? "", start: start.toISOString(), end: new Date(start.getTime() + a.duration * 60_000).toISOString() }
        : { title, description: url ?? "", allDay: true, start: gun, end: ymd(addDays(parseYmd(gun), 1)) },
    });
  };
  const gorev = () => api("/api/tasks", { body: { title, notes: url ?? "", due: a.date, kind: a.kind, duration_min: a.duration, auto_queue: 1 } });
  const gelen = () => api("/api/inbox", { body: { text: share.text, url, source: "paylas" } });

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="card space-y-1">
        <h1 className="text-xl font-bold">{title || "Eklenecek bir şey yok"}</h1>
        <p className="muted text-sm">{a.date ? `${a.kind ? "Son gün " : ""}${relDay(a.date)}${a.time ? ` ${a.time}` : ""}` : "Tarih bulunamadı"}</p>
        {url && <p className="muted break-all text-xs">{url}</p>}
      </div>
      <div className="grid gap-3">
        <button className="btn-primary min-h-14 justify-center text-base" disabled={busy || bos} onClick={() => run(takvim, "Takvime eklendi", "/takvim")}>
          Takvime ekle
        </button>
        <button className="btn-ghost min-h-14 justify-center text-base" disabled={busy || bos} onClick={() => run(gorev, "Görev eklendi", "/gorevler")}>
          Görev yap
        </button>
        <button className="btn-ghost min-h-14 justify-center text-base" disabled={busy || bos} onClick={() => run(gelen, "Gelen kutusuna eklendi", "/gelen-kutusu")}>
          Gelen&apos;e at
        </button>
      </div>
    </div>
  );
}

export default function OnayPage() {
  return (
    <Suspense fallback={null}>
      <Onay />
    </Suspense>
  );
}
