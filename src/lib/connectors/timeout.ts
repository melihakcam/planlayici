import { ConnectorError } from "./types.ts";

export const SYNC_TIMEOUT_MS = 25_000;

/** Süre dolunca denetleyiciyi iptal eder ve hata verir; zamanlayıcı her durumda temizlenir. */
export async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const ac = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(ac.signal),
      new Promise<T>((_, rej) => {
        timer = setTimeout(() => {
          ac.abort();
          rej(new ConnectorError("Eşitleme zaman aşımına uğradı"));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Tek isteğin süresi: genel sınır ile kalan bütçenin küçüğü. */
export const syncTimeoutFor = (remainingMs: number, perRequest = SYNC_TIMEOUT_MS) => Math.max(1, Math.min(perRequest, remainingMs));
