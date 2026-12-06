import { addDays } from "@/lib/db";
import { body, json, route } from "@/lib/http";
import { applyTemplate, clearTemplateDay, deleteTemplate, listTemplates, saveTemplate, templateDays } from "@/lib/sablonlar";

export const dynamic = "force-dynamic";

/** Şablonlar ve bugünden itibaren iki hafta içinde şablon uygulanmış günler. */
export const GET = route(async () => {
  const now = new Date();
  const [templates, days] = await Promise.all([listTemplates(), templateDays(addDays(now, 1).getTime(), addDays(now, 14).getTime())]);
  return json({ templates, days: [...days].map(([date, d]) => ({ date, name: d.name })) });
});

/**
 * { action: "apply", date, templateId } · { action: "clear", date }
 * { action: "save", id?, name, content } · { action: "delete", id }
 */
export const POST = route(async (req) => {
  const b = await body<{ action?: string; date?: string; templateId?: string; id?: string; name?: string; content?: unknown }>(req);
  if (b.action === "apply") return json(await applyTemplate(String(b.date), String(b.templateId)));
  if (b.action === "save") return json({ id: await saveTemplate(b) });
  if (b.action === "clear") await clearTemplateDay(String(b.date));
  else if (b.action === "delete") await deleteTemplate(String(b.id));
  else return json({ error: "Geçersiz işlem" }, 400);
  return json({ ok: true });
});
