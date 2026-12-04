import { NextResponse } from "next/server";
import { runAs } from "@/lib/db";
import { addInbox, processInbox } from "@/lib/inbox";
import { suggest } from "@/lib/oneri";
import { createTask } from "@/lib/tasks";
import { recentCaptureCount, userForToken } from "@/lib/tokens";
import { isExtensionOrigin } from "@/lib/tokenutil";
import { countAttempt, LockedError } from "@/lib/users";

export const dynamic = "force-dynamic";

const MAX_PER_MINUTE = 30;
const MAX_BODY = 20_000;

/** CORS yalnızca tarayıcı eklentisi kaynağına açılır (çerez yok, yalnızca Bearer anahtarı). */
function cors(origin: string | null): Record<string, string> {
  if (!isExtensionOrigin(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

const reply = (data: unknown, status: number, origin: string | null, extra: Record<string, string> = {}) =>
  NextResponse.json(data, { status, headers: { ...cors(origin), "Cache-Control": "no-store", ...extra } });

export async function OPTIONS(req: Request) {
  const origin = req.headers.get("origin");
  return new NextResponse(null, { status: isExtensionOrigin(origin) ? 204 : 403, headers: cors(origin) });
}

/** Tarayıcı eklentisinden gelen yakalama: Authorization: Bearer <kişisel anahtar>, gövde {text, url, title, selection}. */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  // Başka bir sitenin sayfası bu uca yazamasın: kaynak yoksa (sunucudan/betikten) ya da eklentiyse devam.
  if (origin && !isExtensionOrigin(origin) && origin !== new URL(req.url).origin) {
    return reply({ error: "Bu kaynaktan kabul edilmiyor" }, 403, null);
  }
  try {
    const userId = await userForToken(req.headers.get("authorization"));
    if (!userId) {
      // Anahtar tahmin etmeye karşı: IP başına yanlış deneme sınırı.
      const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "bilinmiyor";
      try {
        await countAttempt(`yakala:${ip}`);
      } catch (e) {
        if (e instanceof LockedError) return reply({ error: e.message }, 429, origin, { "Retry-After": String(Math.ceil(e.retryAfterSec)) });
        throw e;
      }
      return reply({ error: "Geçersiz anahtar" }, 401, origin);
    }
    if ((await recentCaptureCount(userId)) >= MAX_PER_MINUTE) {
      return reply({ error: "Çok sık gönderiyorsun, biraz bekle" }, 429, origin, { "Retry-After": "30" });
    }
    const raw = await req.text();
    if (raw.length > MAX_BODY) return reply({ error: "İçerik çok büyük" }, 413, origin);
    let b: Record<string, unknown> = {};
    try {
      const j = JSON.parse(raw);
      if (j && typeof j === "object" && !Array.isArray(j)) b = j as Record<string, unknown>;
    } catch {
      return reply({ error: "Geçersiz JSON" }, 400, origin);
    }
    const s = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : "");
    // "hedef": "gorev" → kullanıcı eklentide açıkça "Görev yap" dedi; öneri (yoksa metin) görev olarak eklenir.
    const asTask = s("hedef") === "gorev";
    const out = await runAs(userId, async () => {
      const item = await addInbox({ text: s("text"), url: s("url"), title: s("title"), selection: s("selection"), source: "eklenti" });
      const suggestion = suggest(item.text, item.info);
      let taskTitle: string | null = null;
      if (asTask) {
        const task = await createTask({
          title: (suggestion?.title || item.text).slice(0, 200),
          due: suggestion?.date ?? null,
          notes: item.url ?? undefined,
          duration_min: suggestion?.durationMin ?? 30,
        });
        await processInbox(item.id);
        taskTitle = task.title;
      }
      return { item, suggestion, taskTitle };
    });
    return reply(
      { ok: true, id: out.item.id, text: out.item.text, url: out.item.url, suggestion: out.suggestion?.label ?? null, task: out.taskTitle },
      201,
      origin,
    );
  } catch (e) {
    const msg = (e as Error).message;
    return reply({ error: msg === "Metin boş" ? "Gönderilecek bir şey yok" : "Beklenmeyen hata" }, msg === "Metin boş" ? 400 : 500, origin);
  }
}
