/** Dışarıdan gelen zaman damgası: geçerliyse ISO biçimi, değilse şimdiki zaman. */
export function zamanVeyaSimdi(value: unknown, now = Date.now()): string {
  const ms = typeof value === "string" ? Date.parse(value) : NaN;
  return new Date(Number.isFinite(ms) ? ms : now).toISOString();
}
