import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// parse.ts "./client" içinden addDays/ymd alıyor; client.ts React ve fetch çektiği için
// node'da doğrudan yüklenemez. Test için aynı iki fonksiyonu veren bir yükleyici kaydedilir.
const hooks = `
export async function resolve(specifier, context, next) {
  if (specifier === "./client") {
    return { url: "data:text/javascript," + encodeURIComponent(
      "export const ymd=(d)=>{const p=(n)=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())};" +
      "export const addDays=(d,n)=>{const r=new Date(d);r.setDate(r.getDate()+n);return r};"
    ), shortCircuit: true };
  }
  return next(specifier, context);
}
`;
register("data:text/javascript," + encodeURIComponent(hooks));

const spec = "./parse.ts";
const { parseTask } = (await import(spec)) as typeof import("./parse");

// Perşembe, 3 Aralık 2026, yerel saat
const NOW = new Date(2026, 11, 3, 10, 0, 0);
const p = (s: string) => parseTask(s, NOW);

test("eski davranış: öncelik, proje, süre, bugün/yarın", () => {
  const r = p("Rapor yaz yarın 45dk !1 #iş");
  assert.equal(r.title, "Rapor yaz");
  assert.equal(r.due, "2026-12-04");
  assert.equal(r.duration, 45);
  assert.equal(r.priority, 1);
  assert.equal(r.project, "iş");
  assert.equal(p("Spor her gün 1s").repeat, "daily");
  assert.equal(p("Spor her gün 1s").duration, 60);
  assert.equal(p("Fatura öde 15.10").due, "2027-10-15");
  assert.equal(p("Fatura öde 15.12").due, "2026-12-15");
  assert.equal(p("Ara bugün").due, "2026-12-03");
  assert.equal(p("Ara öbür gün").due, "2026-12-05");
  assert.equal(p("Ara haftaya").due, "2026-12-10");
});

test("eski davranış: hafta günü (aynı gün ise bir sonraki hafta)", () => {
  assert.equal(p("Ara cuma").due, "2026-12-04");
  assert.equal(p("Ara perşembe").due, "2026-12-10");
  assert.equal(p("Ara pazartesi").due, "2026-12-07");
});

test("boş/anlamsız girdide başlık ham metne düşer", () => {
  assert.equal(p("yarın").title, "yarın");
  assert.equal(p("  !1 #iş ").title, "!1 #iş");
  assert.equal(p("").title, "");
});

test("saat: 15:00, saat 3te, sabah/akşam", () => {
  let r = p("Toplantı yarın 15:00");
  assert.equal(r.time, "15:00");
  assert.equal(r.timePref, "ogle");
  assert.equal(r.title, "Toplantı");
  assert.equal(r.due, "2026-12-04");

  r = p("Doktor saat 3te");
  assert.equal(r.time, "15:00");
  assert.equal(r.title, "Doktor");

  r = p("Koşu sabah");
  assert.equal(r.timePref, "sabah");
  assert.equal(r.time, null);
  assert.equal(r.title, "Koşu");

  r = p("Sunum yarın akşam");
  assert.equal(r.timePref, "aksam");
  assert.equal(r.due, "2026-12-04");
  assert.equal(r.title, "Sunum");

  r = p("Rapor öğleden sonra");
  assert.equal(r.timePref, "ogle");
  assert.equal(r.title, "Rapor");

  r = p("Film gece");
  assert.equal(r.timePref, "aksam");
});

test("saat: akşam 8de, sabah 9'da, gece 2de", () => {
  assert.equal(p("Yemek akşam 8de").time, "20:00");
  assert.equal(p("Yemek akşam 8de").title, "Yemek");
  assert.equal(p("Koşu sabah 9'da").time, "09:00");
  assert.equal(p("Koşu sabah 9'da").timePref, "sabah");
  assert.equal(p("Nöbet gece 2de").time, "02:00");
  assert.equal(p("Ara saat 18:30").time, "18:30");
  assert.equal(p("Ara saat 25:00").time, null);
});

test("akşam yemeği başlıktan silinmez", () => {
  const r = p("Akşam yemeği hazırla");
  assert.equal(r.title, "Akşam yemeği hazırla");
  assert.equal(r.timePref, null);
});

test("son tarihler: cumaya kadar, ay sonuna kadar, 3 gün içinde, gelecek hafta", () => {
  let r = p("Rapor cumaya kadar");
  assert.equal(r.due, "2026-12-04");
  assert.equal(r.title, "Rapor");

  r = p("Vergi ay sonuna kadar");
  assert.equal(r.due, "2026-12-31");
  assert.equal(r.title, "Vergi");

  r = p("Başvuru 3 gün içinde");
  assert.equal(r.due, "2026-12-06");
  assert.equal(r.title, "Başvuru");

  r = p("Plan gelecek hafta");
  assert.equal(r.due, "2026-12-10");
  assert.equal(r.title, "Plan");

  assert.equal(p("Sunum gelecek hafta cuma").due, "2026-12-11");
  assert.equal(p("Sunum haftaya salı").due, "2026-12-08");
  assert.equal(p("Gezi hafta sonu").due, "2026-12-05");
});

test("Türkçe ekler: cumaya, pazartesiye, yarına, 15.10'da, yarın'a", () => {
  assert.equal(p("Ödev cumaya").due, "2026-12-04");
  assert.equal(p("Ödev cumaya").title, "Ödev");
  assert.equal(p("Ödev pazartesiye").due, "2026-12-07");
  assert.equal(p("Ödev yarına").due, "2026-12-04");
  assert.equal(p("Ödev yarına").title, "Ödev");
  assert.equal(p("Ödev yarın'a").due, "2026-12-04");
  assert.equal(p("Ödev yarın'a").title, "Ödev");
  assert.equal(p("Fatura 15.12'de").due, "2026-12-15");
  assert.equal(p("Fatura 15.12'de").title, "Fatura");
  assert.equal(p("Ödev salıya").due, "2026-12-08");
  assert.equal(p("Ödev Salı'ya").due, "2026-12-08");
  assert.equal(p("Ödev ÇARŞAMBAYA").due, "2026-12-09");
  assert.equal(p("Kurs 20 aralık'a kadar").due, "2026-12-20");
  assert.equal(p("Kurs 5 mart").due, "2027-03-05");
});

test("geçersiz tarih (31.02) yok sayılır", () => {
  const r = p("Not 31.02");
  assert.equal(r.due, null);
});

test("tekrar: her pazartesi, hafta içi her gün", () => {
  let r = p("Spor her pazartesi");
  assert.equal(r.repeat, "weekly");
  assert.deepEqual(r.repeatDays, [1]);
  assert.equal(r.due, null);
  assert.equal(r.title, "Spor");

  r = p("Spor her pazartesi ve çarşamba 1 saat");
  assert.deepEqual(r.repeatDays, [1, 3]);
  assert.equal(r.duration, 60);
  assert.equal(r.title, "Spor");

  r = p("Yürüyüş hafta içi her gün");
  assert.equal(r.repeat, "daily");
  assert.deepEqual(r.repeatDays, [1, 2, 3, 4, 5]);
  assert.equal(r.title, "Yürüyüş");

  r = p("Su iç her gün");
  assert.equal(r.repeat, "daily");
  assert.equal(r.repeatDays, null);

  r = p("Temizlik her hafta");
  assert.equal(r.repeat, "weekly");
  r = p("Kira her ay");
  assert.equal(r.repeat, "monthly");
  r = p("Vitamin her sabah");
  assert.equal(r.repeat, "daily");
  assert.equal(r.timePref, "sabah");
});

test("süre: 1.5 saat, yarım saat, çeyrek saat, 2 saat 30 dk", () => {
  assert.equal(p("Oku 1.5 saat").duration, 90);
  assert.equal(p("Oku 1,5 saat").duration, 90);
  assert.equal(p("Oku 1.5 saat").title, "Oku");
  assert.equal(p("Oku yarım saat").duration, 30);
  assert.equal(p("Oku çeyrek saat").duration, 15);
  assert.equal(p("Oku 2 saat 30 dk").duration, 150);
  assert.equal(p("Oku 2 saat 30 dk").title, "Oku");
  assert.equal(p("Oku 1s30dk").duration, 90);
  assert.equal(p("Oku iki saat").duration, 120);
  assert.equal(p("Oku bir buçuk saat").duration, 90);
  assert.equal(p("Oku 45 dakikalık").duration, 45);
  assert.equal(p("Oku 2 saatlik").duration, 120);
});

test("süre ve saat karışmaz", () => {
  const r = p("Toplantı saat 3te 2 saat");
  assert.equal(r.time, "15:00");
  assert.equal(r.duration, 120);
  assert.equal(r.title, "Toplantı");
});

test("kişi: esma ile, @esma, ikimiz", () => {
  let r = p("Proje toplantısı esma ile");
  assert.equal(r.assignee, "esma");
  assert.equal(r.title, "Proje toplantısı");

  r = p("Esma ile yemek");
  assert.equal(r.assignee, "Esma");
  assert.equal(r.title, "yemek");

  r = p("Market @esma");
  assert.equal(r.assignee, "esma");
  assert.equal(r.title, "Market");

  r = p("Çamaşır ikimiz");
  assert.equal(r.assignee, "ikimiz");
  assert.equal(r.title, "Çamaşır");

  r = p("Şule'yle kahve");
  assert.equal(r.assignee, "Şule");

  assert.equal(p("Alışveriş yap").assignee, null);
});

test("enerji: derin/zor/odak, hafif/kolay/rutin", () => {
  let r = p("Tez yaz derin iş");
  assert.equal(r.energy, "derin");
  assert.equal(r.title, "Tez yaz");
  assert.equal(p("Kod zor").energy, "derin");
  assert.equal(p("Odak makale oku").energy, "derin");
  r = p("Mail cevapla hafif");
  assert.equal(r.energy, "hafif");
  assert.equal(r.title, "Mail cevapla");
  assert.equal(p("Kolay iş fatura").energy, "hafif");
  assert.equal(p("Rutin kontrol").energy, "hafif");
  assert.equal(p("Düz iş").energy, null);
});

test("hepsi bir arada", () => {
  const r = p("Esma ile sunum hazırla cumaya kadar saat 3te 1.5 saat derin !2 #okul");
  assert.deepEqual(
    { ...r },
    {
      title: "sunum hazırla",
      due: "2026-12-04",
      priority: 2,
      duration: 90,
      project: "okul",
      repeat: null,
      repeatDays: null,
      time: "15:00",
      timePref: "ogle",
      assignee: "Esma",
      energy: "derin",
    },
  );
});

test("Türkçe karakterli proje ve büyük harfli girdi", () => {
  const r = p("ÖDEV TESLİM YARIN #öğrenci");
  assert.equal(r.project, "öğrenci");
  assert.equal(r.due, "2026-12-04");
  assert.equal(r.title, "ÖDEV TESLİM");
});

test("virgüllü girdi", () => {
  const r = p("Rapor, yarın, 30dk");
  assert.equal(r.title, "Rapor");
  assert.equal(r.duration, 30);
  assert.equal(r.due, "2026-12-04");
});
