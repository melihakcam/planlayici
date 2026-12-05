"use client";

import { useEffect, useRef } from "react";
import { api } from "@/lib/client";
import { emitChanged, onChanged, toast } from "./toast";

type Entry = { id: string; kind: string; label: string; createdMs: number; expiresMs: number };

const FRESH_MS = 10 * 60_000;
const KEY = "geri-bildirildi";

/**
 * Otomatik modda yapılan taze değişiklikleri (yeniden plan, yarının planı…) bir bildirimle duyurur ve
 * bildirimin üstünden tek dokunuşla "Geri al" sunar. Her kayıt yalnızca bir kez gösterilir.
 */
export default function UndoToasts() {
  const busy = useRef(false);

  useEffect(() => {
    const seen = new Set<string>(JSON.parse(sessionStorage.getItem(KEY) ?? "[]"));
    const remember = () => sessionStorage.setItem(KEY, JSON.stringify([...seen].slice(-50)));

    const check = async () => {
      if (busy.current || document.visibilityState !== "visible") return;
      busy.current = true;
      try {
        const { items } = await api<{ items: Entry[] }>("/api/geri");
        for (const e of items) {
          if (seen.has(e.id) || Date.now() - e.createdMs > FRESH_MS) continue;
          seen.add(e.id);
          remember();
          // Bugün sayfasında aynı geri alma zaten kartta duruyor
          if (window.location.pathname === "/") continue;
          toast(e.label, "info", {
            action: {
              label: "Geri al",
              onClick: async () => {
                try {
                  const r = await api<{ kept: number }>("/api/geri", { body: { id: e.id } });
                  toast(r.kept ? `Geri alındı (${r.kept} blok başlandığı için yerinde kaldı)` : "Geri alındı", "success");
                  emitChanged();
                } catch (err) {
                  toast((err as Error).message, "error");
                }
              },
            },
          });
        }
      } catch {
      } finally {
        busy.current = false;
      }
    };

    const first = setTimeout(check, 3000);
    const off = onChanged(() => setTimeout(check, 1200));
    const t = setInterval(check, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      off();
    };
  }, []);

  return null;
}
