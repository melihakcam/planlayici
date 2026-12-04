// Ortak yardımcılar: ayarlar (chrome.storage.local) ve sunucuya gönderme.

export async function getConfig() {
  const { appUrl = "", token = "" } = await chrome.storage.local.get(["appUrl", "token"]);
  return { appUrl, token };
}

/** Kullanıcının yazdığı adresi kök adrese çevirir; http/https değilse null. */
export function normalizeAppUrl(input) {
  try {
    const u = new URL(String(input).trim());
    if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))) return null;
    return u.origin;
  } catch {
    return null;
  }
}

/**
 * payload: { text, url, title, selection, hedef? }. Başarıda sunucu yanıtı döner:
 * { ok, text, url, suggestion, task }. Hata olursa Türkçe mesajlı Error fırlatır.
 */
export async function send(payload) {
  const { appUrl, token } = await getConfig();
  if (!appUrl || !token) throw new Error("Önce eklenti ayarlarından uygulama adresini ve anahtarı gir.");
  let res;
  try {
    res = await fetch(`${appUrl}/api/yakala`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error("Uygulamaya ulaşılamadı. Adresi ve izni kontrol et.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Gönderilemedi (${res.status})`);
  await chrome.storage.local.set({ last: { at: Date.now(), suggestion: data.suggestion ?? null, text: data.text ?? "" } });
  return data;
}
