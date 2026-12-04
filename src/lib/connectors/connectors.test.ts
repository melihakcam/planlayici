import test from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { decryptWith, deriveKey, encryptWith } from "./crypto.ts";
// @ts-ignore
import { planItems } from "./plan.ts";
// @ts-ignore
import { gmailQuery, mapGmailMessage, senderName } from "./gmail.ts";
// @ts-ignore
import { mapDriveFile } from "./drive.ts";
// @ts-ignore
import { mapNotionPage, parseDatabaseId } from "./notion.ts";
// @ts-ignore
import { mapClickUpTask } from "./clickup.ts";
// @ts-ignore
import { mapSlackPins, mapSlackStars, slackText } from "./slack.ts";

const key = deriveKey("test-anahtari-en-az-16-karakter");

test("şifreleme gidiş-dönüş", () => {
  const plain = JSON.stringify({ token: "pk_123", ç: "ğüşiöı" });
  const enc = encryptWith(key, plain);
  assert.notEqual(enc, plain);
  assert.ok(!enc.includes("pk_123"));
  assert.equal(decryptWith(key, enc), plain);
  assert.notEqual(encryptWith(key, plain), enc); // her seferinde yeni iv
});

test("şifreli veride kurcalama ve yanlış anahtar yakalanır", () => {
  const enc = encryptWith(key, "gizli");
  const [v, iv, tag, ct] = enc.split(".");
  const flipped = Buffer.from(ct, "base64url");
  flipped[0] ^= 1;
  assert.throws(() => decryptWith(key, [v, iv, tag, flipped.toString("base64url")].join(".")));
  const badTag = Buffer.from(tag, "base64url");
  badTag[0] ^= 1;
  assert.throws(() => decryptWith(key, [v, iv, badTag.toString("base64url"), ct].join(".")));
  assert.throws(() => decryptWith(deriveKey("baska-bir-anahtar-123456"), enc));
  assert.throws(() => decryptWith(key, "bozuk"));
});

test("anahtar tanımsız ya da kısaysa güvenli kapanır", () => {
  assert.throws(() => deriveKey(undefined));
  assert.throws(() => deriveKey("kisa"));
});

test("tekrar eden öğeler ayıklanır, sınır uygulanır", () => {
  const mk = (id: string, extra = {}) => ({ externalId: id, kind: "inbox" as const, title: id, url: "https://x", ...extra });
  const known = new Map<string, string | null>([["a", null], ["t", "L1"]]);
  const r = planItems([mk("a"), mk("b"), mk("b"), mk("c"), mk("d"), mk("t", { syncUpdates: true, kind: "task" }), mk("")], known, 2);
  assert.deepEqual(r.create.map((i: { externalId: string }) => i.externalId), ["b", "c"]);
  assert.deepEqual(r.update.map((u: { localId: string }) => u.localId), ["L1"]);
  // güncelleme kapalıysa mevcut öğe dokunulmaz
  assert.equal(planItems([mk("t", { kind: "task" })], known, 5).update.length, 0);
});

test("Gmail eşlemesi", () => {
  const it = mapGmailMessage({
    id: "18c",
    snippet: "x".repeat(1000),
    payload: { headers: [{ name: "Subject", value: "Toplantı\nnotları" }, { name: "From", value: '"Ayşe Yılmaz" <ayse@x.com>' }] },
  });
  assert.equal(it.title, "Toplantı notları — Ayşe Yılmaz");
  assert.equal(it.url, "https://mail.google.com/mail/u/0/#inbox/18c");
  assert.equal(it.externalId, "18c");
  assert.equal(mapGmailMessage({ id: "1" }).title, "(konu yok)");
  assert.equal(senderName("a@b.com"), "a@b.com");
  assert.match(gmailQuery('Pla"n'), /label:"Plan"/);
});

test("Drive eşlemesi", () => {
  const it = mapDriveFile({ id: "f1", name: "Bütçe", webViewLink: "https://docs.google.com/x", owners: [{ displayName: "Esma" }] });
  assert.equal(it.title, "Bütçe — Esma seninle paylaştı");
  assert.equal(it.url, "https://docs.google.com/x");
});

test("Notion eşlemesi: başlık, tarih, arşivlenmiş atlanır", () => {
  const page = {
    id: "p-1",
    url: "https://www.notion.so/p1",
    properties: {
      Ad: { type: "title", title: [{ plain_text: "Rapor " }, { plain_text: "yaz" }] },
      Tarih: { type: "date", date: { start: "2026-12-10T09:00:00+03:00" } },
    },
  };
  const it = mapNotionPage(page)!;
  assert.equal(it.title, "Rapor yaz");
  assert.equal(it.due, "2026-12-10");
  assert.equal(it.kind, "task");
  assert.equal(mapNotionPage({ ...page, archived: true }), null);
  assert.equal(mapNotionPage({ id: "x", properties: { A: { type: "title", title: [] } } })!.due, null);
  assert.equal(parseDatabaseId("https://www.notion.so/ws/Gorevler-0123456789abcdef0123456789abcdef?v=1"), "0123456789abcdef0123456789abcdef");
  assert.equal(parseDatabaseId("yanlış"), null);
});

test("ClickUp eşlemesi: tarih, kapalı durumu", () => {
  const open = mapClickUpTask({ id: "9", name: "Fatura", url: "https://app.clickup.com/t/9", due_date: String(Date.parse("2026-12-10T12:00:00Z")), status: { type: "open" } });
  assert.equal(open.due, "2026-12-10");
  assert.equal(open.done, false);
  assert.equal(open.syncUpdates, true);
  assert.equal(mapClickUpTask({ id: "8", status: { type: "closed" } }).done, true);
  assert.equal(mapClickUpTask({ id: "7", due_date: null }).due, null);
});

test("Slack eşlemesi: kaydedilenler ve raptiye tepkisi", () => {
  const msg = { ts: "1700000000.0001", text: "Bak <https://a.com|şuna> &amp; <@U12>", permalink: "https://t.slack.com/archives/C1/p1" };
  const stars = mapSlackStars([{ type: "message", channel: "C1", message: msg }, { type: "file", channel: "C1" }, { type: "message", channel: "C2", message: { ts: "1" } }]);
  assert.equal(stars.length, 1);
  assert.equal(stars[0].externalId, "C1:1700000000.0001");
  assert.equal(stars[0].title, "Bak şuna & @kişi");
  const pins = mapSlackPins([
    { type: "message", channel: "C1", message: { ...msg, reactions: [{ name: "pushpin" }] } },
    { type: "message", channel: "C1", message: { ...msg, ts: "2", reactions: [{ name: "eyes" }] } },
  ]);
  assert.deepEqual(pins.map((p: { externalId: string }) => p.externalId), ["C1:1700000000.0001"]);
  assert.equal(slackText("x".repeat(500)).length, 300);
});
