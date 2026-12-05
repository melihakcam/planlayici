/** Sınıf adlarını birleştirir (yalnızca doğru değerler) */
export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}
