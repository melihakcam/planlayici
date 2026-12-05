/** Renk temaları. Değerler globals.css'teki data-theme blokları ile aynı tutulur. */
export const THEMES = [
  { id: "mor", name: "Mor", light: ["#7c3aed", "#db2777", "#f97316"], dark: ["#8b5cf6", "#ec4899", "#fb923c"], meta: "#7c3aed", bg: ["#f8fafc", "#0b1120"] },
  { id: "okyanus", name: "Okyanus", light: ["#0284c7", "#0891b2", "#0d9488"], dark: ["#38bdf8", "#22d3ee", "#2dd4bf"], meta: "#0284c7", bg: ["#f4f9fc", "#081420"] },
  { id: "gunbatimi", name: "Gün batımı", light: ["#d9480f", "#e11d48", "#f59e0b"], dark: ["#fb923c", "#fb7185", "#fbbf24"], meta: "#d9480f", bg: ["#fdf8f4", "#190f0e"] },
  { id: "orman", name: "Orman", light: ["#15803d", "#0d9488", "#ca8a04"], dark: ["#4ade80", "#2dd4bf", "#facc15"], meta: "#15803d", bg: ["#f4faf5", "#09150f"] },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];
export const DEFAULT_THEME: ThemeId = "mor";
export const isThemeId = (v: unknown): v is ThemeId => THEMES.some((t) => t.id === v);
export const themeOf = (v: unknown) => THEMES.find((t) => t.id === v) ?? THEMES[0];

/** Tarayıcıda temayı uygular: html[data-theme], localStorage, çerez (PWA theme_color için) ve meta. */
export function applyTheme(id: ThemeId) {
  const t = themeOf(id);
  const root = document.documentElement;
  root.setAttribute("data-theme", t.id);
  try {
    localStorage.setItem("palette", t.id);
  } catch {}
  document.cookie = `palette=${t.id}; path=/; max-age=31536000; samesite=lax`;
  syncThemeColor();
}

/** Kayıtlı koyu/açık modu ve renk temasını <html> üzerine yeniden yazar (layout.tsx'teki betikle aynı kural). */
export function restoreTheme() {
  try {
    const root = document.documentElement;
    const mode = localStorage.getItem("theme");
    root.classList.toggle("dark", mode === "dark" || (!mode && matchMedia("(prefers-color-scheme: dark)").matches));
    root.setAttribute("data-theme", themeOf(localStorage.getItem("palette")).id);
    syncThemeColor();
  } catch {}
}

/** Tarayıcı çubuğu rengi: koyu/açık moda göre */
export function syncThemeColor() {
  const t = themeOf(document.documentElement.getAttribute("data-theme"));
  const dark = document.documentElement.classList.contains("dark");
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  const m = document.createElement("meta");
  m.name = "theme-color";
  m.content = t.bg[dark ? 1 : 0];
  document.head.appendChild(m);
}
