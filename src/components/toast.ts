"use client";

export type ToastKind = "info" | "success" | "error";

export type ToastAction = { label: string; onClick: () => void | Promise<void> };
export type ToastOptions = { action?: ToastAction; duration?: number };

/** Ekranda kısa bir bildirim gösterir. `action` verilirse yanında bir düğme çıkar (ör. "Geri al"). */
export function toast(message: string, kind: ToastKind = "info", options: ToastOptions = {}) {
  window.dispatchEvent(new CustomEvent("planlayici:toast", { detail: { message, kind, ...options } }));
}

/** Veriler değiştiğinde (ör. senkron sonrası) sayfaların yenilenmesi için. */
export function emitChanged() {
  window.dispatchEvent(new Event("planlayici:changed"));
}

export function onChanged(cb: () => void) {
  window.addEventListener("planlayici:changed", cb);
  return () => window.removeEventListener("planlayici:changed", cb);
}
