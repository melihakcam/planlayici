"use client";

import { Moon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, fmtTime, useApi } from "@/lib/client";
import { onChanged, toast } from "./toast";
import TaskActions from "./TaskActions";
import EmojiReaction from "./rare/emoji-reaction";

type Closing = {
  date: string;
  done: { id: string; title: string }[];
  carried: { id: string; title: string; minutes: number; postponed: number }[];
  note: string;
  answers: number;
  timeline?: { planned: Span[]; actual: Span[] };
};
type Span = { title: string; startMs: number; endMs: number };

/**
 * Gün sonu kapanışı (yaklaşık 2 dk): biten işler, devreden işler (bırak / küçült / yarına) ve tek satır not.
 * Gün bitirildiyse ya da akşam 18'den sonra görünür.
 */
export default function GunSonu() {
  const state = useApi<{ state: { endMs: number | null } | null }>("/api/gun");
  const c = useApi<Closing>("/api/gun-sonu");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  const [mood, setMood] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touched = useRef(false);
  const moodQueue = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => onChanged(() => (c.reload(), state.reload())));
  useEffect(() => {
    if (c.data) setNote(c.data.note);
  }, [c.data]);

  const date = c.data?.date;
  useEffect(() => {
    touched.current = false;
    // Geç gelen yanıt, arada yapılan seçimi ezmesin
    if (date) api<{ mood: number | null }>(`/api/journal?date=${date}`).then((j) => touched.current || setMood(j.mood), () => {});
  }, [date]);

  const pickMood = (v: number | null) => {
    touched.current = true;
    setMood(v);
    // İstekler sırayla gider: son dokunuş son kaydedilen olur
    moodQueue.current = moodQueue.current
      .then(() => api("/api/journal", { method: "PUT", body: { date, mood: v } }))
      .catch((e) => toast((e as Error).message, "error"));
  };

  const ended = Boolean(state.data?.state?.endMs && state.data.state.endMs <= Date.now());
  if (!c.data || !(ended || new Date().getHours() >= 18)) return null;

  const save = (v: string) => {
    setNote(v);
    setSaved(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      await api("/api/gun-sonu", { method: "PUT", body: { date: c.data?.date, note: v } });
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
      {c.data.timeline && (c.data.timeline.planned.length > 0 || c.data.timeline.actual.length > 0) && (
        <div className="grid grid-cols-2 gap-2">
          <Timeline title="Planlanan" items={c.data.timeline.planned} />
          <Timeline title="Gerçekleşen" items={c.data.timeline.actual} />
        </div>
      )}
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
      <div className="space-y-1">
        <p className="muted text-xs">Bugün nasıl geçti?</p>
        <EmojiReaction value={mood} onChange={pickMood} />
      </div>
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

function Timeline({ title, items }: { title: string; items: Span[] }) {
  return (
    <div className="min-w-0">
      <p className="muted text-xs">{title}</p>
      {items.length === 0 ? (
        <p className="muted mt-1 text-xs">Kayıt yok.</p>
      ) : (
        <ol className="mt-1 space-y-1">
          {items.map((i, n) => (
            <li key={n} className="rounded-lg border border-theme px-2 py-1 text-xs">
              <span className="muted block tabular-nums">
                {fmtTime(new Date(i.startMs))}–{fmtTime(new Date(i.endMs))}
              </span>
              <span className="block truncate font-medium">{i.title}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
