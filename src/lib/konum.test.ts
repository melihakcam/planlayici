import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { sehirKonumu } from "./konum.ts";

const yanit = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

test("şehir adı koordinata çevrilir", async () => {
  assert.deepEqual(await sehirKonumu("Ankara", yanit({ results: [{ latitude: 39.9, longitude: 32.8 }] })), { lat: 39.9, lon: 32.8 });
});

test("boş ad, bulunamayan şehir ve hata null döner", async () => {
  assert.equal(await sehirKonumu("  ", yanit({})), null);
  assert.equal(await sehirKonumu("yok", yanit({})), null);
  assert.equal(await sehirKonumu("Ankara", yanit({}, 500)), null);
  assert.equal(await sehirKonumu("Ankara", (async () => { throw new Error("ağ yok"); }) as typeof fetch), null);
});
