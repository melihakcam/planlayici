"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ToastDetail } from "./rare/toast";

const Toaster = dynamic(() => import("./rare/toast"), { ssr: false });

/** Bildirim yığınını ilk bildirimde yükler; yüklenene kadar gelenleri biriktirir. */
export default function ToasterHost({ raised }: { raised?: boolean }) {
  const [needed, setNeeded] = useState(false);
  const queue = useRef<ToastDetail[]>([]);
  const stop = useRef<() => void>(() => {});

  useEffect(() => {
    const h = (e: Event) => {
      queue.current.push((e as CustomEvent).detail as ToastDetail);
      setNeeded(true);
    };
    window.addEventListener("planlayici:toast", h);
    stop.current = () => window.removeEventListener("planlayici:toast", h);
    return () => stop.current();
  }, []);

  const drain = useCallback(() => {
    stop.current();
    return queue.current.splice(0);
  }, []);

  return needed ? <Toaster drain={drain} raised={raised} /> : null;
}
