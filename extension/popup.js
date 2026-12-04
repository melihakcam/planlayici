import { getConfig, send } from "./shared.js";

const $ = (id) => document.getElementById(id);
let page = { title: "", url: "" };

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  page = { title: tab?.title || "", url: tab?.url || "" };
  $("title").textContent = page.title || "(başlıksız sayfa)";
  $("url").textContent = page.url;
  const { appUrl, token } = await getConfig();
  if (!appUrl || !token) {
    $("result").innerHTML = '<span class="err">Önce eklenti ayarlarını yap.</span>';
  }
})();

$("settings").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

async function go(hedef) {
  $("inbox").disabled = $("task").disabled = true;
  $("result").textContent = "Gönderiliyor…";
  try {
    const note = $("note").value.trim();
    const r = await send({
      text: note,
      url: /^https?:/.test(page.url) ? page.url : "",
      title: page.title,
      hedef,
    });
    const out = $("result");
    out.textContent = "";
    const ok = document.createElement("div");
    ok.className = "ok";
    ok.textContent = r.task ? `Göreve çevrildi: ${r.task}` : "Gelen kutusuna eklendi.";
    out.append(ok);
    if (r.suggestion && !r.task) {
      const s = document.createElement("div");
      s.className = "sug";
      s.textContent = `Öneri: ${r.suggestion}. Gelen kutusunda tek dokunuşla ekleyebilirsin.`;
      out.append(s);
    }
  } catch (e) {
    $("result").innerHTML = "";
    const err = document.createElement("span");
    err.className = "err";
    err.textContent = e.message;
    $("result").append(err);
    $("inbox").disabled = $("task").disabled = false;
  }
}

$("inbox").addEventListener("click", () => go(""));
$("task").addEventListener("click", () => go("gorev"));
