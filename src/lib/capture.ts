"use client";

import { emitChanged } from "@/components/toast";

const KEY = "planlayici:yakala-kuyrugu";

type Queued = { id: string; text: string; source: string; created_at: string };

const read = (): Queued[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
};
const write = (q: Queued[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(q));
  } catch {}
  window.dispatchEvent(new Event("planlayici:kuyruk"));
};

export const pendingCount = () => read().length;

/** Çıkışta bekleyen notları temizle: aynı cihazda sonra giren başka bir kullanıcının adına gönderilmesin. */
export function clearQueue() {
  write([]);
}

export function onPending(cb: () => void) {
  window.addEventListener("planlayici:kuyruk", cb);
  return () => window.removeEventListener("planlayici:kuyruk", cb);
}

async function send(item: Queued): Promise<"ok" | "retry" | "drop"> {
  try {
    const res = await fetch("/api/inbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(item),
    });
    if (res.ok) return "ok";
    // Oturum düştüyse ya da sunucu hatasıysa sonra tekrar dene; geçersiz içeriği at.
    return res.status === 401 || res.status >= 500 ? "retry" : "drop";
  } catch {
    return "retry";
  }
}

let flushing = false;

/** Bekleyen yakalamaları sırayla gönderir. */
export async function flushQueue() {
  if (flushing) return;
  flushing = true;
  try {
    let sent = false;
    for (const item of read()) {
      const r = await send(item);
      if (r === "retry") break;
      write(read().filter((x) => x.id !== item.id));
      sent = sent || r === "ok";
    }
    if (sent) emitChanged();
  } finally {
    flushing = false;
  }
}

/**
 * Yazılanı anında gelen kutusuna bırakır. Önce yerel kuyruğa yazılır (arayüz hemen kapanır),
 * sonra arka planda gönderilir; bağlantı yoksa kuyrukta bekler ve çevrimiçi olunca gider.
 */
export function capture(text: string, source = "yakala") {
  const item: Queued = { id: crypto.randomUUID(), text: text.trim(), source, created_at: new Date().toISOString() };
  write([...read(), item]);
  void flushQueue();
}
