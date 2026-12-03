"use client";

import { CalendarClock, Clock, Flag, Plus, Timer, User, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { relDay } from "@/lib/client";
import { capture } from "@/lib/capture";
import { parseTask } from "@/lib/parse";
import { PRIORITY_LABEL } from "@/lib/types";
import { toast } from "./toast";

const PREF = { sabah: "Sabah", ogle: "Öğle", aksam: "Akşam" } as const;

/** Anlık yakalama: Enter ile gelen kutusuna düşer; altta canlı ayrıştırma önizlemesi. */
export default function CaptureForm({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  const p = text.trim() ? parseTask(text) : null;
  useEffect(() => ref.current?.focus(), []);

  const submit = () => {
    if (!text.trim()) return;
    capture(text);
    toast("Gelen kutusuna eklendi", "success");
    setText("");
    onDone();
  };

  const chip = "chip bg-gray-100 dark:bg-white/10";
  return (
    <div>
      <div className="flex gap-2">
        <input
          ref={ref}
          className="input"
          placeholder="Aklına geleni yaz… (ör. yarın akşam esma ile 2 saat rapor)"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        <button className="btn-primary shrink-0" onClick={submit} disabled={!text.trim()} aria-label="Gelen kutusuna ekle">
          <Plus size={16} />
        </button>
      </div>
      {p && (
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs" aria-label="Ayrıştırma önizlemesi">
          {p.due && <span className="chip bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-100"><CalendarClock size={12} aria-hidden /> {relDay(p.due)}</span>}
          {(p.time || p.timePref) && <span className={chip}><Clock size={12} aria-hidden /> {p.time ?? PREF[p.timePref!]}</span>}
          {p.duration && <span className={chip}><Timer size={12} aria-hidden /> {p.duration} dk</span>}
          {p.priority && <span className="chip bg-red-50 text-red-700 dark:bg-red-500/15"><Flag size={12} aria-hidden /> {PRIORITY_LABEL[p.priority]}</span>}
          {p.assignee && <span className={chip}><User size={12} aria-hidden /> {p.assignee}</span>}
          {p.energy && <span className={chip}><Zap size={12} aria-hidden /> {p.energy === "derin" ? "Derin iş" : "Hafif iş"}</span>}
          {p.project && <span className={chip}># {p.project}</span>}
        </div>
      )}
    </div>
  );
}
