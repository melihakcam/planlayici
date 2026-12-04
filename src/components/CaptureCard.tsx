"use client";

import { Bookmark, Copy, KeyRound, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/toast";
import { api, useApi } from "@/lib/client";
import type { CaptureToken } from "@/lib/tokens";

/** Yer imi düğmesi: bulunulan sayfayı (ve seçili yazıyı) bu uygulamanın /paylas adresine taşır. */
function bookmarklet(origin: string) {
  const code =
    `(function(){var s=String(getSelection()||'').slice(0,1500);` +
    `location.href='${origin}/paylas?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title)+(s?'&text='+encodeURIComponent(s):'');})()`;
  return `javascript:${code}`;
}

export default function CaptureCard() {
  const tokens = useApi<CaptureToken[]>("/api/yakala-anahtar");
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const link = useRef<HTMLAnchorElement>(null);

  // React "javascript:" adreslerini href olarak kabul etmez; yer imi bağlantısı doğrudan DOM'a yazılır.
  useEffect(() => {
    link.current?.setAttribute("href", bookmarklet(location.origin));
  }, []);

  const create = async () => {
    setBusy(true);
    try {
      const t = await api<CaptureToken & { token: string }>("/api/yakala-anahtar", { body: { name } });
      setFresh(t.token);
      setName("");
      tokens.reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (t: CaptureToken) => {
    if (!confirm(`"${t.name}" anahtarı iptal edilsin mi? Bu anahtarı kullanan eklenti artık gönderemez.`)) return;
    try {
      await api(`/api/yakala-anahtar/${t.id}`, { method: "DELETE" });
      tokens.setData((d) => d?.filter((x) => x.id !== t.id));
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(fresh ?? "");
      toast("Anahtar kopyalandı", "success");
    } catch {
      toast("Kopyalanamadı, elle seç ve kopyala", "error");
    }
  };

  return (
    <section className="card space-y-4">
      <div>
        <h2 className="flex items-center gap-2 font-semibold">
          <KeyRound size={18} aria-hidden /> Yakalama anahtarları
        </h2>
        <p className="muted mt-1 text-sm">
          Chrome eklentisi bu anahtarla gelen kutuna not bırakır. Anahtar yalnızca oluşturulurken bir kez gösterilir; kaybedersen iptal edip yenisini oluştur.
        </p>
      </div>

      {fresh && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm dark:bg-amber-500/10">
          <p className="mb-2 font-medium">Yeni anahtarın (bir daha gösterilmez):</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-lg bg-white px-2 py-1.5 text-xs dark:bg-black/30">{fresh}</code>
            <button className="btn-ghost shrink-0" onClick={copy}>
              <Copy size={16} aria-hidden /> Kopyala
            </button>
          </div>
          <button className="muted mt-2 text-xs underline" onClick={() => setFresh(null)}>
            Kopyaladım, gizle
          </button>
        </div>
      )}

      <ul className="space-y-2">
        {(tokens.data ?? []).map((t) => (
          <li key={t.id} className="flex items-center gap-3 rounded-xl border px-3 py-2 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{t.name}</p>
              <p className="muted text-xs">
                {t.prefix}… · {new Date(t.created_at).toLocaleDateString("tr-TR")} ·{" "}
                {t.last_used_at ? `son kullanım ${new Date(t.last_used_at).toLocaleDateString("tr-TR")}` : "henüz kullanılmadı"}
              </p>
            </div>
            <button className="btn-ghost" aria-label={`${t.name} anahtarını iptal et`} onClick={() => revoke(t)}>
              <Trash2 size={16} aria-hidden />
            </button>
          </li>
        ))}
        {tokens.data?.length === 0 && <li className="muted text-sm">Henüz anahtar yok.</li>}
      </ul>

      <div className="flex gap-2">
        <input className="input" placeholder="Anahtar adı (ör. Evdeki Chrome)" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn-primary shrink-0" disabled={busy} onClick={create}>
          Oluştur
        </button>
      </div>

      <div className="border-t pt-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Bookmark size={16} aria-hidden /> Yer imi düğmesi
        </h3>
        <p className="muted mt-1 text-sm">
          Aşağıdaki düğmeyi yer imleri çubuğuna sürükle. Herhangi bir sayfada tıklayınca sayfa (ve seçili yazı) bu uygulamaya gelir; onaylayınca gelen kutusuna düşer. Anahtar gerekmez.
        </p>
        <a ref={link} onClick={(e) => e.preventDefault()} draggable className="btn-ghost mt-2 inline-flex cursor-grab" title="Yer imleri çubuğuna sürükle">
          <Bookmark size={16} aria-hidden /> Planlayıcı'ya gönder
        </a>
      </div>
    </section>
  );
}
