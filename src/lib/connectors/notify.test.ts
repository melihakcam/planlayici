import test from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { buildConnectorNotifications } from "./notify.ts";
import type { ImportBatch, ImportedItem } from "./types";

const item = (title: string, kind: ImportedItem["kind"] = "inbox", done = false): ImportedItem => ({ title, kind, done });
const prefs = { clickupNew: true, inboxNew: true };

test("ClickUp: tek iş başlığıyla, çok iş sayıyla bildirilir", () => {
  const one = buildConnectorNotifications([{ service: "clickup", created: [item("Fatura", "task")] }], prefs);
  assert.equal(one.length, 1);
  assert.equal(one[0].title, "ClickUp'tan yeni iş: Fatura");
  assert.equal(one[0].url, "/gorevler");

  const many = buildConnectorNotifications([{ service: "clickup", created: [item("A", "task"), item("B", "task")] }], prefs);
  assert.equal(many.length, 1);
  assert.equal(many[0].title, "ClickUp'tan 2 yeni iş");
});

test("ClickUp: kapanmış işler ve gelen kutusu öğeleri bildirime girmez", () => {
  const r = buildConnectorNotifications(
    [{ service: "clickup", created: [item("Bitmiş", "task", true), item("Gelen", "inbox")] }],
    prefs,
  );
  assert.deepEqual(r, []);
});

test("Gmail ve Slack tek bildirimde toplanır, kaynak sırası sabittir", () => {
  const r = buildConnectorNotifications(
    [
      { service: "slack", created: [item("Slack mesajı")] },
      { service: "gmail", created: [item("Posta 1"), item("Posta 2")] },
    ],
    prefs,
  );
  assert.equal(r.length, 1);
  assert.equal(r[0].title, "Gelen kutusunda 3 yeni öğe (Gmail, Slack)");
  assert.equal(r[0].url, "/gelen-kutusu");
});

test("Yalnızca bir kaynak varsa parantezde o yazar; diğer servisler yok sayılır", () => {
  const r = buildConnectorNotifications(
    [
      { service: "slack", created: [item("Kaydedilen")] },
      { service: "drive", created: [item("Dosya")] },
      { service: "notion", created: [item("Sayfa", "task")] },
    ],
    prefs,
  );
  assert.equal(r.length, 1);
  assert.equal(r[0].title, "Gelen kutusunda 1 yeni öğe (Slack)");
});

test("Tercih kapalıysa o tür bildirilmez", () => {
  const batches: ImportBatch[] = [
    { service: "clickup", created: [item("İş", "task")] },
    { service: "gmail", created: [item("Posta")] },
  ];
  assert.equal(buildConnectorNotifications(batches, { clickupNew: false, inboxNew: false }).length, 0);
  const onlyInbox = buildConnectorNotifications(batches, { clickupNew: false, inboxNew: true });
  assert.equal(onlyInbox.length, 1);
  assert.match(onlyInbox[0].title, /Gelen kutusunda/);
  const onlyClickup = buildConnectorNotifications(batches, { clickupNew: true, inboxNew: false });
  assert.equal(onlyClickup.length, 1);
  assert.match(onlyClickup[0].title, /ClickUp/);
});

test("Boş girdi bildirim üretmez", () => {
  assert.deepEqual(buildConnectorNotifications([], prefs), []);
  assert.deepEqual(buildConnectorNotifications([{ service: "gmail", created: [] }], prefs), []);
});
