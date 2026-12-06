/**
 * Sırayla kaydeden otomatik kayıt: aynı anda yalnızca bir istek gider. Sürerken gelen değerlerden yalnızca en
 * sonuncusu, istek bitince gönderilir. Böylece yavaş dönen eski bir kayıt yeni değerin üstüne yazamaz.
 */
export function siraliKaydedici<T>(kaydet: (deger: T) => Promise<void>, hata?: (e: unknown) => void) {
  let calisiyor = false;
  let bekleyen: { deger: T } | null = null;
  const dongu = async () => {
    calisiyor = true;
    try {
      while (bekleyen) {
        const { deger } = bekleyen;
        bekleyen = null;
        try {
          await kaydet(deger);
        } catch (e) {
          hata?.(e);
        }
      }
    } finally {
      calisiyor = false;
    }
  };
  return {
    iste(deger: T) {
      bekleyen = { deger };
      if (!calisiyor) return dongu();
    },
    /** Kayıt sürüyor ya da sırada değer var mı */
    mesgul: () => calisiyor || bekleyen !== null,
  };
}
