/**
 * Geçici arayüz: hava durumu verisi henüz bağlı değil, bu yüzden her zaman null ("bilinmiyor") döner.
 * bas ve bit milisaniye cinsinden zaman damgasıdır; aralıkta yağış ya da kar bekleniyorsa true, beklenmiyorsa false.
 */
export async function yagisVarMi(_lat: number, _lon: number, _bas: number, _bit: number): Promise<boolean | null> {
  return null;
}
