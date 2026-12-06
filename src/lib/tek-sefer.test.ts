import test from "node:test";
import assert from "node:assert/strict";
import { tekSeferlik } from "./tek-sefer.ts";

test("aynı anahtarla ikinci çağrı ilki bitene kadar çalışmaz", async () => {
  const kilit = tekSeferlik();
  let sayac = 0;
  let birak!: () => void;
  const bekle = new Promise<void>((r) => (birak = r));
  const ilk = kilit("melih", async () => {
    sayac++;
    await bekle;
    return 1;
  });
  const ikinci = await kilit("melih", async () => {
    sayac++;
    return 2;
  });
  assert.deepEqual(ikinci, { ok: false });
  // Başka kullanıcı engellenmez
  assert.deepEqual(await kilit("esma", async () => 3), { ok: true, deger: 3 });
  birak();
  assert.deepEqual(await ilk, { ok: true, deger: 1 });
  assert.equal(sayac, 1);
  // İş bitince kilit kalkar, hata olsa bile
  await assert.rejects(kilit("melih", async () => { throw new Error("x"); }));
  assert.deepEqual(await kilit("melih", async () => 4), { ok: true, deger: 4 });
});
