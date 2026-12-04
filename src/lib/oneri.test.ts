import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// parse.ts "./client" içinden addDays/ymd alıyor; test için aynı iki işlevi veren bir yükleyici kaydedilir.
const hooks = `
export async function resolve(specifier, context, next) {
  if (specifier === "./client") {
    return { url: "data:text/javascript," + encodeURIComponent(
      "export const ymd=(d)=>{const p=(n)=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())};" +
      "export const addDays=(d,n)=>{const r=new Date(d);r.setDate(r.getDate()+n);return r};"
    ), shortCircuit: true };
  }
  if (specifier === "./parse") return next("./parse.ts", context);
  return next(specifier, context);
}
`;
register("data:text/javascript," + encodeURIComponent(hooks));

const spec = "./oneri.ts";
const { suggest, suggestFromLink, composeShare } = (await import(spec)) as typeof import("./oneri");
type LinkInfo = import("./oneri").LinkInfo;

const NOW = new Date(2026, 11, 3, 10, 0, 0);
const base: LinkInfo = { url: "https://x.com/a", host: "x.com", title: "", ogTitle: "", ogDescription: "", kind: "sayfa", site: null, dates: [], icsUrl: null };

test("form + son gün → görev önerisi", () => {
  const s = suggestFromLink({ ...base, kind: "form", site: "Google Forms", title: "Anketi doldur - Google Forms", dates: [{ date: "2026-12-12", time: null, kind: "sonGun", raw: "" }] })!;
  assert.equal(s.kind, "gorev");
  assert.equal(s.label, "Görev: Formu doldur: Anketi doldur · son gün 12 Ara");
  assert.equal(s.date, "2026-12-12");
});

test("etkinlik sayfası + saat → etkinlik önerisi", () => {
  const s = suggestFromLink({ ...base, kind: "etkinlik", ogTitle: "Yıl sonu buluşması", dates: [{ date: "2026-12-14", time: "19:00", kind: "etkinlik", raw: "" }] })!;
  assert.equal(s.kind, "etkinlik");
  assert.equal(s.label, "Etkinlik: Yıl sonu buluşması · 14 Ara 19:00");
  assert.equal(s.durationMin, 60);
});

test("tarihsiz form hâlâ görev, tarihsiz sayfa öneri vermez", () => {
  assert.equal(suggestFromLink({ ...base, kind: "form", title: "Anket" })!.kind, "gorev");
  assert.equal(suggestFromLink({ ...base, title: "Haber" }), null);
});

test("sayfa + son gün → görev; saatli ama son gün ipuçlu → görev", () => {
  const s = suggestFromLink({ ...base, title: "Burs başvurusu", dates: [{ date: "2026-12-20", time: "23:59", kind: "sonGun", raw: "" }] })!;
  assert.equal(s.kind, "gorev");
  assert.equal(s.label, "Görev: Burs başvurusu · son gün 20 Ara");
});

test("düz metin: 'yarın 15:00 toplantı' etkinlik, tarihsiz not öneri vermez", () => {
  const s = suggest("yarın 15:00 toplantı", null, NOW)!;
  assert.equal(s.kind, "etkinlik");
  assert.equal(s.date, "2026-12-04");
  assert.equal(s.time, "15:00");
  assert.equal(suggest("süt al", null, NOW), null);
  assert.equal(suggest("rapor yaz yarın", null, NOW)!.kind, "gorev");
});

test("öneri: bağlantı bilgisi metinden önceliklidir", () => {
  const info: LinkInfo = { ...base, kind: "form", title: "Anket" };
  assert.equal(suggest("yarın 15:00 toplantı", info, NOW)!.from, "link");
});

test("paylaşım birleştirme: tekrarsız, bağlantı ayrı", () => {
  assert.deepEqual(composeShare({ title: "Başlık", text: "Başlık https://a.com/x", url: "https://a.com/x" }), { text: "Başlık", url: "https://a.com/x" });
  assert.deepEqual(composeShare({ url: "https://a.com" }), { text: "https://a.com", url: "https://a.com" });
  assert.deepEqual(composeShare({ text: "yarın 15:00 toplantı" }), { text: "yarın 15:00 toplantı", url: null });
  assert.deepEqual(composeShare({ title: "A", text: "B", url: "" }), { text: "A — B", url: null });
});
