"use client";

import { Inbox } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "@/components/toast";
import { api } from "@/lib/client";

function Onay() {
  const q = useSearchParams();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const title = q.get("title") ?? "";
  const text = q.get("text") ?? "";
  const url = q.get("url") ?? "";

  const add = async () => {
    setBusy(true);
    try {
      await api("/api/inbox", { body: { title, text, url, source: "paylas" } });
      router.replace("/gelen-kutusu");
    } catch (e) {
      toast((e as Error).message, "error");
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="mb-1 flex items-center gap-2 text-2xl font-extrabold tracking-tight">
        <Inbox size={24} aria-hidden /> Gelen kutusuna eklensin mi?
      </h1>
      <p className="muted mb-4 text-sm">Başka bir siteden geldi; yalnızca sen onaylarsan eklenir.</p>
      <div className="panel space-y-1 rounded-2xl border p-4 text-sm">
        {title && <p className="font-medium">{title}</p>}
        {text && <p>{text}</p>}
        {url && <p className="muted break-all">{url}</p>}
        {!title && !text && !url && <p className="muted">Eklenecek bir şey yok.</p>}
      </div>
      <div className="mt-4 flex gap-2">
        <button className="btn-primary" disabled={busy || (!title && !text && !url)} onClick={add}>
          Gelen kutusuna ekle
        </button>
        <button className="btn-ghost" onClick={() => router.replace("/gelen-kutusu")}>
          Vazgeç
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
