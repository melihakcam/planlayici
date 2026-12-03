"use client";

import { CalendarDays, Lock, User } from "lucide-react";
import { useEffect, useState } from "react";

export default function LoginPage() {
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/giris")
      .then((r) => r.json())
      .then((d) => setNeedsSetup(Boolean(d.needsSetup)))
      .catch(() => setNeedsSetup(false));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/giris", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password, displayName, setup: needsSetup === true, setupToken }),
    });
    if (res.ok) {
      // Yalnızca aynı sitedeki bir sayfaya dön: "/\evil.com" gibi değerler tarayıcıda başka siteye çözülür.
      const next = new URL(new URLSearchParams(window.location.search).get("next") || "/", window.location.origin);
      window.location.href = next.origin === window.location.origin ? next.pathname + next.search : "/";
    } else {
      setError((await res.json().catch(() => ({}))).error || "Giriş başarısız");
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[80vh] items-center justify-center">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-600 text-white">
            <CalendarDays size={18} />
          </span>
          <span className="text-xl font-bold">Planlayıcı</span>
        </div>
        {needsSetup && <p className="muted text-sm">Henüz hesap yok. İlk hesabı oluştur; mevcut veriler bu hesaba bağlanır.</p>}
        {needsSetup && (
          <input
            className="input"
            type="password"
            placeholder="Kurulum anahtarı"
            autoComplete="off"
            value={setupToken}
            onChange={(e) => setSetupToken(e.target.value)}
          />
        )}
        {needsSetup && (
          <input className="input" placeholder="Görünen ad" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        )}
        <div className="relative">
          <User size={16} className="muted absolute left-3 top-2.5" />
          <input
            autoFocus
            className="input pl-9"
            placeholder="Kullanıcı adı"
            autoComplete="username"
            autoCapitalize="none"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>
        <div className="relative">
          <Lock size={16} className="muted absolute left-3 top-2.5" />
          <input
            type="password"
            className="input pl-9"
            placeholder={needsSetup ? "Şifre (en az 10 karakter)" : "Şifre"}
            autoComplete={needsSetup ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full" disabled={busy || needsSetup === null || !username || !password || (needsSetup === true && !setupToken)}>
          {busy ? "Bekleyin…" : needsSetup ? "İlk hesabı oluştur" : "Giriş yap"}
        </button>
      </form>
    </div>
  );
}
