/**
 * Aynı anahtarla (ör. kullanıcı) çalışan iş bitmeden gelen ikinci çağrı beklemez ve çalışmaz: "meşgul" döner.
 * Düğmeye art arda basınca aynı planlama iki kez yapılıp bloklar çift yazılmasın diye.
 */
export function tekSeferlik() {
  const calisan = new Set<string>();
  return async <T>(anahtar: string, fn: () => Promise<T>): Promise<{ ok: true; deger: T } | { ok: false }> => {
    if (calisan.has(anahtar)) return { ok: false };
    calisan.add(anahtar);
    try {
      return { ok: true, deger: await fn() };
    } finally {
      calisan.delete(anahtar);
    }
  };
}
