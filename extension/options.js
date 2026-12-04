import { getConfig, normalizeAppUrl } from "./shared.js";

const $ = (id) => document.getElementById(id);
const msg = (text, ok) => {
  $("msg").textContent = text;
  $("msg").className = ok ? "ok" : "err";
};

getConfig().then(({ appUrl, token }) => {
  $("appUrl").value = appUrl;
  $("token").value = token;
});

$("save").addEventListener("click", async () => {
  const origin = normalizeAppUrl($("appUrl").value);
  const token = $("token").value.trim();
  if (!origin) return msg("Adres geçersiz. https:// ile başlayan bir adres gir.", false);
  if (!/^plk_[A-Za-z0-9_-]{43}$/.test(token)) return msg("Anahtar geçersiz görünüyor. Ayarlar sayfasından kopyaladığın metni olduğu gibi yapıştır.", false);
  // Eklenti yalnızca bu adrese erişir; tarayıcı bunun için bir kez izin ister.
  const granted = await chrome.permissions.request({ origins: [`${origin}/*`] });
  if (!granted) return msg("Adrese erişim izni verilmedi.", false);
  await chrome.storage.local.set({ appUrl: origin, token });
  msg("Kaydedildi.", true);
});
