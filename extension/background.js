import { send } from "./shared.js";

const MENU_ID = "planlayici-gonder";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Planlayıcı'ya gönder",
      contexts: ["page", "link", "selection"],
    });
  });
});

function flash(text, color) {
  chrome.action.setBadgeBackgroundColor({ color });
  chrome.action.setBadgeText({ text });
  setTimeout(() => chrome.action.setBadgeText({ text: "" }), 2500);
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID) return;
  // Seçili yazı varsa o; bağlantıya tıklandıysa bağlantı; yoksa sayfa.
  const payload = {
    selection: info.selectionText || "",
    url: info.linkUrl || info.pageUrl || tab?.url || "",
    title: info.linkUrl ? "" : tab?.title || "",
  };
  try {
    await send(payload);
    flash("✓", "#16a34a");
  } catch (e) {
    flash("!", "#dc2626");
    await chrome.storage.local.set({ lastError: String(e.message || e) });
  }
});
