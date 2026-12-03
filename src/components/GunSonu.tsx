"use client";

import { Moon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, useApi, ymd } from "@/lib/client";
import { onChanged } from "./toast";
import TaskActions from "./TaskActions";

type Closing = {
  date: string;
  done: { id: string; title: string }[];
  carried: { id: string; title: string; minutes: number; postponed: number }[];
  note: string;
  answers: number;
};

/**
 * Gün sonu kapanışı (yaklaşık 2 dk): biten işler, devreden işler (bırak / küçült / yarına) ve tek satır not.
 * Gün bitirildiyse ya da akşam 18'den sonra görünür.
 */
export default function GunSonu() {
  const date = ymd(new Date());
  const state = useApi<{ state: { endMs: number | null } | null }>("/api/gun");
  const c = useApi<Closing>(`/api/gun-sonu?date=${date}`);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => onChanged(() => (c.reload(), state.reload())));
  useEffect(() => {
    if (c.data) setNote(c.data.note);
  }, [c.data]);

  const ended = Boolean(state.data?.state?.endMs && state.data.state.endMs <= Date.now());
  if (!c.data || !(ended || new Date().getHours() >= 18)) return null;

  const save = (v: string) => {
    setNote(v);
    setSaved(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      await api("/api/gun-sonu", { method: "PUT", body: { date, note: v } });
      setSaved(true);
    }, 700);
  };

  return (
    <section className="card space-y-3" aria-label="Gün sonu kapanışı">
      <h2 className="flex items-center gap-2 font-semibold">
        <Moon size={18} className="text-brand-600" /> Günü kapat
      </h2>
      <div>
        <p className="muted text-xs">Bugün biten ({c.data.done.length})</p>
        {c.data.done.length === 0 ? (
          <p className="text-sm">Bugün kayda geçen bitmiş iş yok; bu da olur.</p>
        ) : (
          <ul className="mt-1 space-y-0.5 text-sm">
            {c.data.done.slice(0, 6).map((t) => (
              <li key={t.id}>✓ {t.title}</li>
            ))}
          </ul>
        )}
      </div>
      {c.data.carried.length > 0 && (
        <div className="space-y-2">
          <p className="muted text-xs">Devreden işler: her biri için bir seçim yapabilirsin</p>
          {c.data.carried.map((t) => (
            <div key={t.id} className="space-y-1">
              <p className="text-sm">{t.title}</p>
              <TaskActions taskId={t.id} actions={["yarina", "kucult", "birak"]} onDone={c.reload} />
            </div>
          ))}
        </div>
      )}
      <div>
        <label className="muted text-xs" htmlFor="kapanis-not">
          Bugüne tek satır not
        </label>
        <input
          id="kapanis-not"
          className="input mt-1"
          maxLength={200}
          placeholder="Ne iyi gitti, yarın neye dikkat edeyim?"
          value={note}
          onChange={(e) => save(e.target.value)}
        />
        {saved && <p className="muted mt-1 text-xs">Kaydedildi.</p>}
      </div>
    </section>
  );
}
