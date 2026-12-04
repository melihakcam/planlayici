import test from "node:test";
import assert from "node:assert/strict";
const spec = "./linkinfo.ts";
const { checkUrl, extractDates, firstUrl, hostKind, isBlockedIp, parseHtml, parseIcs, summarize } = (await import(spec)) as typeof import("./linkinfo");

// Perşembe, 3 Aralık 2026
const NOW = new Date(2026, 11, 3, 10, 0, 0);

test("özel ve yerel IPv4 aralıkları engellenir", () => {
  for (const ip of ["0.0.0.0", "10.1.2.3", "127.0.0.1", "127.255.255.254", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.168.1.1", "100.64.0.1", "198.18.0.1", "224.0.0.1", "255.255.255.255", "192.0.0.8"]) {
    assert.equal(isBlockedIp(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "1.1.1.1", "172.15.0.1", "172.32.0.1", "100.63.0.1", "93.184.216.34"]) {
    assert.equal(isBlockedIp(ip), false, ip);
  }
});

test("IPv6 özel aralıkları ve IPv4-eşlemeli adresler engellenir", () => {
  for (const ip of ["::", "::1", "fe80::1", "fe80::1%eth0", "fc00::1", "fd12:3456::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:10.0.0.1", "::ffff:a9fe:a9fe", "64:ff9b::7f00:1", "2002:7f00:1::1", "2001:db8::1", "[::1]", "::127.0.0.1", "0:0:0:0:0:0:0:1", "64:ff9b:1::1", "64:ff9b:1:0:0:0:808:808"]) {
    assert.equal(isBlockedIp(ip), true, ip);
  }
  for (const ip of ["2606:4700:4700::1111", "2001:4860:4860::8888", "::ffff:8.8.8.8", "::ffff:808:808", "64:ff9b::808:808"]) {
    assert.equal(isBlockedIp(ip), false, ip);
  }
  assert.equal(isBlockedIp("not-an-ip"), true);
});

test("checkUrl: yalnızca güvenli http/https adresleri", () => {
  assert.equal(checkUrl("https://example.com/a?b=1").ok, true);
  assert.equal(checkUrl("http://example.com").ok, true);
  for (const bad of [
    "ftp://example.com", "file:///etc/passwd", "javascript:alert(1)", "gopher://x", "data:text/html,x",
    "http://localhost/", "http://LOCALHOST:8080", "http://foo.localhost/", "http://router.local/", "http://db.internal/",
    "http://127.0.0.1/", "http://127.1/", "http://2130706433/", "http://0x7f.0.0.1/", "http://0177.0.0.1/",
    "http://169.254.169.254/latest/meta-data", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://[fe80::1]/",
    "http://user:pass@example.com/", "https://example.com:22/", "https://example.com:6379/", "not a url", "",
  ]) {
    assert.equal(checkUrl(bad).ok, false, bad);
  }
});

test("bilinen form/etkinlik konakları ve .ics", () => {
  assert.deepEqual(hostKind("https://docs.google.com/forms/d/e/abc/viewform"), { kind: "form", name: "Google Forms" });
  assert.equal(hostKind("https://forms.gle/xyz")?.kind, "form");
  assert.equal(hostKind("https://acme.typeform.com/to/abc")?.name, "Typeform");
  assert.equal(hostKind("https://forms.office.com/r/abc")?.name, "Microsoft Forms");
  assert.equal(hostKind("https://www.eventbrite.com.tr/e/123")?.name, "Eventbrite");
  assert.equal(hostKind("https://www.meetup.com/x/events/1")?.name, "Meetup");
  assert.equal(hostKind("https://lu.ma/abc")?.name, "Luma");
  assert.equal(hostKind("https://example.com/takvim.ics")?.kind, "ics");
  assert.equal(hostKind("https://docs.google.com/document/d/1")?.kind, undefined);
  assert.equal(hostKind("https://notgoogle.com/forms"), null);
});

test("metindeki ilk bağlantı", () => {
  assert.equal(firstUrl("bak şuna https://example.com/a?x=1, güzel"), "https://example.com/a?x=1");
  assert.equal(firstUrl("bağlantı yok"), null);
});

test("tarih: Türkçe 'son gün 12 Aralık'", () => {
  const [h] = extractDates("Anketi doldurmak için son gün 12 Aralık", NOW);
  assert.equal(h.date, "2026-12-12");
  assert.equal(h.kind, "sonGun");
  assert.equal(h.time, null);
});

test("tarih: gg.aa.yyyy, ISO ve eğik çizgi", () => {
  assert.equal(extractDates("Son başvuru: 12.12.2026", NOW)[0].date, "2026-12-12");
  assert.equal(extractDates("Son başvuru: 12.12.2026", NOW)[0].kind, "sonGun");
  assert.equal(extractDates("tarih 2027-01-05", NOW)[0].date, "2027-01-05");
  assert.equal(extractDates("toplantı 15/12/2026", NOW)[0].date, "2026-12-15");
});

test("tarih: İngilizce 'deadline Dec 12' ve 'December 12, 2026'", () => {
  const [a] = extractDates("Registration deadline Dec 12", NOW);
  assert.equal(a.date, "2026-12-12");
  assert.equal(a.kind, "sonGun");
  assert.equal(extractDates("Opens December 20, 2026", NOW)[0].date, "2026-12-20");
  assert.equal(extractDates("Due by 12th of December", NOW)[0].kind, "sonGun");
});

test("tarih: etkinlik saati ve 'tarih:' ipucu", () => {
  const [a] = extractDates("Tarih: 14 Aralık 19:00", NOW);
  assert.deepEqual([a.date, a.time, a.kind], ["2026-12-14", "19:00", "etkinlik"]);
  assert.equal(extractDates("14 Aralık saat 19.30'da buluşuyoruz", NOW)[0].time, "19:30");
  assert.equal(extractDates("Dec 14 at 7:30 pm", NOW)[0].time, "19:30");
  assert.equal(extractDates("19:00, 14 Aralık", NOW)[0].time, "19:00");
});

test("tarih: yılsız tarih bir sonraki yıla kayar, geçmiş atılır, geçersiz atılır", () => {
  assert.equal(extractDates("2 Aralık", NOW)[0].date, "2027-12-02");
  assert.equal(extractDates("Son gün 5 Ocak", NOW)[0].date, "2027-01-05");
  assert.equal(extractDates("10.10.2020", NOW).length, 0);
  assert.equal(extractDates("31 Şubat", NOW).length, 0);
  assert.equal(extractDates("30.02.2027", NOW).length, 0);
  assert.equal(extractDates("2090-01-01", NOW).length, 0);
});

test("tarih: son gün ipuçlu olanlar önce gelir; 'kadar' sonradan", () => {
  const r = extractDates("Etkinlik 20 Aralık 18:00. Başvurular 12 Aralık'a kadar", NOW);
  assert.equal(r[0].date, "2026-12-12");
  assert.equal(r[0].kind, "sonGun");
  assert.equal(r[1].date, "2026-12-20");
});

test("tarih: tarih olmayan metinler (saat, sürüm numarası) yok sayılır", () => {
  assert.equal(extractDates("Saat 19:00'da ara, sürüm 1.2.3, 12.12 fiyat", NOW).length, 0);
});

test("html: başlık, og alanları, .ics bağlantısı ve JSON-LD", () => {
  const html = `<html><head><title> Yıl Sonu &amp; Anket </title>
    <meta property="og:title" content="Anket &quot;Aralık&quot;">
    <meta name="description" content="Son gün 12 Aralık">
    <script type="application/ld+json">{"@type":"Event","startDate":"2026-12-14T19:00:00+03:00"}</script>
    </head><body><p>Merhaba</p><a href="/cal/etkinlik.ics">Takvime ekle</a><script>var x="1 Ocak 2027"</script></body></html>`;
  const h = parseHtml(html, "https://example.com/e/1", NOW);
  assert.equal(h.title, "Yıl Sonu & Anket");
  assert.equal(h.ogTitle, 'Anket "Aralık"');
  assert.equal(h.ogDescription, "Son gün 12 Aralık");
  assert.equal(h.icsUrl, "https://example.com/cal/etkinlik.ics");
  assert.deepEqual(h.jsonLdDates[0], { date: "2026-12-14", time: "19:00", kind: "etkinlik", raw: "startDate" });
  assert.ok(!h.text.includes("1 Ocak 2027"));
});

test("ics: ilk etkinlik", () => {
  const ics = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Yıl sonu\\, kutlama\r\nDTSTART;TZID=Europe/Istanbul:20261214T190000\r\nEND:VEVENT\r\nEND:VCALENDAR";
  const r = parseIcs(ics, NOW)!;
  assert.equal(r.title, "Yıl sonu, kutlama");
  assert.deepEqual([r.hit.date, r.hit.time], ["2026-12-14", "19:00"]);
  assert.equal(parseIcs("BEGIN:VEVENT\nDTSTART:20200101\nEND:VEVENT", NOW), null);
  assert.equal(parseIcs("boş", NOW), null);
});

test("summarize: form sayfası ve ics dosyası", () => {
  const form = summarize(
    "https://docs.google.com/forms/d/e/abc/viewform",
    "text/html",
    "<title>Memnuniyet anketi - Google Forms</title><p>Son gün 12 Aralık</p>",
    NOW,
  );
  assert.equal(form.kind, "form");
  assert.equal(form.site, "Google Forms");
  assert.equal(form.dates[0].date, "2026-12-12");
  const cal = summarize("https://example.com/a.ics", "text/calendar", "BEGIN:VEVENT\nSUMMARY:Toplantı\nDTSTART:20261215T100000\nEND:VEVENT", NOW);
  assert.equal(cal.kind, "ics");
  assert.equal(cal.title, "Toplantı");
});
