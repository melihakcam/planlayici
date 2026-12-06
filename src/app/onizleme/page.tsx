import { notFound } from "next/navigation";
import Onizleme from "./Onizleme";

/** Yeni bileşenlerin örnek verili görünümü. Yalnızca geliştirmede açılır. */
export default function Sayfa() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Onizleme />;
}
