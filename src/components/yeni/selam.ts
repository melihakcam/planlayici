const SAAT = 3_600_000;

/**
 * Selam gün başlangıcına göre: gün başlatıldıysa ilk saatlerde "Günaydın" (gece vardiyasından sonra öğleden
 * sonra uyananlar için de); başlatılmadıysa saate göre.
 */
export function selamla(simdi: Date, gunBaslangici?: number | null): string {
  if (gunBaslangici != null && simdi.getTime() >= gunBaslangici) {
    const gecen = simdi.getTime() - gunBaslangici;
    if (gecen < 5 * SAAT) return "Günaydın";
    const s = simdi.getHours();
    return s >= 18 || s < 5 ? "İyi akşamlar" : "İyi günler";
  }
  const s = simdi.getHours();
  return s < 6 ? "İyi geceler" : s < 12 ? "Günaydın" : s < 18 ? "İyi günler" : "İyi akşamlar";
}
