"use client";

import { X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect } from "react";
import { AnimatePresence, m } from "./motion";

export default function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const instant = useReducedMotion() ? { duration: 0 } : undefined;
  useEffect(() => {
    if (!open) return;
    // İçerideki bir panel Escape'i kendisi kullandıysa pencere açık kalır
    const h = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <m.div
          key="modal"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
          onMouseDown={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: instant ?? { duration: 0.12 } }}
          transition={instant ?? { duration: 0.15 }}
        >
          <m.div
            className={`panel max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border p-5 shadow-xl sm:rounded-2xl ${wide ? "sm:max-w-2xl" : "sm:max-w-lg"}`}
            onMouseDown={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, y: 28, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98, transition: instant ?? { duration: 0.12 } }}
            transition={instant ?? { type: "spring", stiffness: 520, damping: 36, mass: 0.8 }}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{title}</h2>
              <button onClick={onClose} className="btn-ghost border-0 p-1.5" aria-label="Kapat">
                <X size={18} />
              </button>
            </div>
            {children}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
