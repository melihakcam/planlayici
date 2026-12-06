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
  if (specifier === "./oneri") return next("./oneri.ts", context);
  return next(specifier, context);
}
`;
register("data:text/javascript," + encodeURIComponent(hooks));

const spec = "./hizli.ts";
const { anla } = (await import(spec)) as typeof import("./hizli");

const now = new Date(2026, 11, 6, 12, 0);

test("son günlü yarışma: görev, başvuru türü, süre ve tarih", () => {
  const a = anla("yarışma başvurusu son gün 20 aralık 3 sa", null, now);
  assert.equal(a.kind, "basvuru");
  assert.equal(a.hedef, "gorev");
  assert.equal(a.date, "2026-12-20");
  assert.equal(a.duration, 180);
  assert.equal(a.title, "yarışma başvurusu");
  assert.ok(a.vurgular.length > 0);
});

test("süre verilmezse hazırlık 3 saattir", () => {
  assert.equal(anla("burs son başvuru 15 aralık", null, now).duration, 180);
});

test("saat varsa takvime, yoksa göreve", () => {
  assert.equal(anla("yarın 15:00 toplantı", null, now).hedef, "etkinlik");
  assert.equal(anla("yarın market", null, now).hedef, "gorev");
  assert.equal(anla("matematik sınavı 18 aralık", null, now).kind, "sinav");
});

test("bağlantıdan başlık ve son gün alınır", () => {
  const url = "https://ornek.org/basvuru";
  const a = anla(
    url,
    { url, host: "ornek.org", title: "Genç Yazılım Yarışması", ogTitle: "", ogDescription: "", kind: "sayfa", site: null, dates: [{ date: "2026-12-30", time: null, kind: "sonGun", raw: "30 Aralık" }], icsUrl: null },
    now,
  );
  assert.equal(a.title, "Genç Yazılım Yarışması");
  assert.equal(a.date, "2026-12-30");
  assert.equal(a.kind, "basvuru");
});
