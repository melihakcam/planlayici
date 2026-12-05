"use client";

import { Copy, ExternalLink, Link2, RefreshCw, Unplug } from "lucide-react";
import { useEffect, useState } from "react";
import { emitChanged, toast } from "@/components/toast";
import { api, useApi } from "@/lib/client";

type Service = {
  id: "gmail" | "drive" | "notion" | "clickup" | "slack";
  name: string;
  imports: string;
  setup: string;
  auth: "google" | "token";
  connected: boolean;
  lastSyncMs: number | null;
  lastError: string | null;
  config: Record<string, string>;
};
type Overview = { keyReady: boolean; googleReady: boolean; services: Service[] };

const SLACK_MANIFEST =
  '{"display_information":{"name":"Planlayıcı"},"oauth_config":{"scopes":{"user":["stars:read","reactions:read"]}},"settings":{"org_deploy_enabled":false,"socket_mode_enabled":false,"token_rotation_enabled":false}}';

const ERR: Record<string, string> = {
  iptal: "Bağlantı iptal edildi.",
  gecersiz: "Oturum doğrulanamadı, tekrar dene.",
  "izin-eksik": "İzin ekranında istenen izni vermedin; bağlanmak için gerekli.",
  "google-yok": "Sunucuda Google anahtarları tanımlı değil.",
  "anahtar-yok": "Sunucuda CONNECTOR_KEY tanımlı değil.",
  genel: "Bağlanırken bir sorun oluştu.",
  servis: "Bilinmeyen servis.",
};

const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? "az önce" : m < 60 ? `${m} dk önce` : m < 1440 ? `${Math.round(m / 60)} sa önce` : new Date(ms).toLocaleDateString("tr-TR");
};

export default function BaglantilarPage() {
  const data = useApi<Overview>("/api/baglantilar");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("baglandi")) toast("Bağlandı", "success");
    if (q.get("hata")) toast(ERR[q.get("hata")!] ?? "Bağlanamadı", "error");
    if (q.size) window.history.replaceState(null, "", "/baglantilar");
  }, []);

  const d = data.data;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
        <Link2 size={24} aria-hidden /> Bağlantılar
      </h1>
      <p className="muted text-sm">
        Başka yerlerdeki işlerin kendiliğinden buraya düşsün. Her 15 dakikada bir kontrol edilir; hiçbir şey sormadan göreve çevrilmez (Notion ve ClickUp hariç: onlar zaten görevdir). Anahtarlar sunucuda şifreli saklanır.
      </p>
      {d && !d.keyReady && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          Sunucuda <code>CONNECTOR_KEY</code> tanımlı değil; güvenlik için bağlantı kurulamaz. README&apos;deki adımlara bak.
        </p>
      )}
      {!d && <div className="skeleton h-40" aria-busy="true" />}
      {d?.services.map((s) => (
        <Card key={s.id} s={s} keyReady={d.keyReady} googleReady={d.googleReady} reload={data.reload} />
      ))}
    </div>
  );
}

function Card({ s, keyReady, googleReady, reload }: { s: Service; keyReady: boolean; googleReady: boolean; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState("");
  const [db, setDb] = useState("");
  const [label, setLabel] = useState(s.config.label ?? "Planlayıcı");
  const [copied, setCopied] = useState(false);
  const copyManifest = async () => {
    try {
      await navigator.clipboard.writeText(SLACK_MANIFEST);
      setCopied(true);
      toast("Manifest kopyalandı", "success");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("Kopyalanamadı; metni elle seçip kopyala", "error");
    }
  };
  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast(ok, "success");
      setToken("");
      reload();
      emitChanged();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const input = "w-full rounded-lg border border-theme bg-transparent px-3 py-2 text-sm";
  return (
    <section className="card space-y-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{s.name}</h2>
          <p className="muted text-xs">{s.imports}</p>
        </div>
        <span className={`chip ${s.connected ? (s.lastError ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300") : "bg-gray-100 dark:bg-white/10"}`}>
          {s.connected ? (s.lastError ? "Hata var" : "Bağlı") : "Bağlı değil"}
        </span>
      </div>

      {s.connected ? (
        <>
          <p className="muted text-xs">Son eşitleme: {s.lastSyncMs ? ago(s.lastSyncMs) : "henüz yok"}</p>
          {s.lastError && <p className="text-sm text-red-600">Son hata: {s.lastError}</p>}
          {s.id === "gmail" && (
            <div className="flex gap-2">
              <input className={input} value={label} maxLength={50} onChange={(e) => setLabel(e.target.value)} aria-label="Gmail etiket adı" />
              <button className="btn-ghost" disabled={busy} onClick={() => act(() => api("/api/baglantilar/gmail", { body: { label } }), "Etiket kaydedildi")}>
                Kaydet
              </button>
            </div>
          )}
          <div className="flex gap-2">
            <button className="btn-ghost" disabled={busy} onClick={() => act(() => api(`/api/baglantilar/${s.id}/sync`, { body: {} }), "Eşitlendi")}>
              <RefreshCw size={16} /> Şimdi eşitle
            </button>
            <button className="btn-ghost" disabled={busy} onClick={() => act(() => api(`/api/baglantilar/${s.id}`, { method: "DELETE" }), "Bağlantı kesildi")}>
              <Unplug size={16} /> Bağlantıyı kes
            </button>
          </div>
          <p className="muted text-xs">Bağlantıyı kesmek daha önce aktarılan görev ve notlara dokunmaz. Google iznini tamamen kaldırmak istersen myaccount.google.com/permissions adresinden kaldırabilirsin.</p>
        </>
      ) : (
        <>
          <p className="muted text-xs">{s.setup}</p>
          {s.id === "slack" && (
            <div className="space-y-2 rounded-xl border border-theme p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium">Slack manifest</p>
                <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={copyManifest}>
                  <Copy size={14} /> {copied ? "Kopyalandı" : "Kopyala"}
                </button>
              </div>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-black/5 p-2 text-[11px] leading-relaxed dark:bg-white/5">
                {SLACK_MANIFEST}
              </pre>
            </div>
          )}
          {s.auth === "google" ? (
            googleReady && keyReady ? (
              <>
                <a href={`/api/baglantilar/google/connect?service=${s.id}`} className="btn-primary w-fit">
                  <ExternalLink size={16} /> {s.name}&apos;i bağla
                </a>
                <p className="muted text-xs">Google “doğrulanmamış uygulama” uyarısı çıkarsa: Gelişmiş → … adresine git. Kendi uygulaman için normaldir.</p>
              </>
            ) : (
              <p className="text-xs text-amber-700">Sunucuda Google anahtarları ya da CONNECTOR_KEY eksik.</p>
            )
          ) : (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                act(() => api(`/api/baglantilar/${s.id}`, { body: { token, databaseId: db } }), "Bağlandı");
              }}
            >
              <input className={input} type="password" autoComplete="off" placeholder="Anahtar" value={token} onChange={(e) => setToken(e.target.value)} required />
              {s.id === "notion" && <input className={input} placeholder="Veritabanı bağlantısı ya da kimliği" value={db} onChange={(e) => setDb(e.target.value)} required />}
              <button className="btn-primary" disabled={busy || !keyReady}>
                <Link2 size={16} /> Bağla
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
