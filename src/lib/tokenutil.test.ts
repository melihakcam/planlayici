import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// tokenutil.ts "./auth" uzantısız içe aktarır; node'da .ts'ye çevrilsin.
register("data:text/javascript," + encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (specifier === "./auth") return next("./auth.ts", context);
  return next(specifier, context);
}
`));

const spec = "./tokenutil.ts";
const { bearer, hashToken, isExtensionOrigin, looksLikeToken, newToken, tokenMatches, trustedIp } = (await import(spec)) as typeof import("./tokenutil");

test("anahtar biçimi ve benzersizlik", () => {
  const a = newToken();
  const b = newToken();
  assert.match(a, /^plk_[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, b);
  assert.equal(looksLikeToken(a), true);
  assert.equal(looksLikeToken("plk_kisa"), false);
  assert.equal(looksLikeToken(a + "x"), false);
  assert.equal(looksLikeToken("xyz_" + a.slice(4)), false);
});

test("özet: sabit, 64 hex, anahtarı içermez", () => {
  const t = newToken();
  const h = hashToken(t);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(hashToken(t), h);
  assert.ok(!h.includes(t.slice(4, 14)));
  assert.equal(hashToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("karşılaştırma: doğru anahtar eşleşir, yanlışı eşleşmez", () => {
  const t = newToken();
  const h = hashToken(t);
  assert.equal(tokenMatches(t, h), true);
  assert.equal(tokenMatches(newToken(), h), false);
  assert.equal(tokenMatches(t, h.slice(0, 63)), false);
  assert.equal(tokenMatches("", h), false);
  assert.equal(tokenMatches(t, ""), false);
});

test("Bearer başlığı ayrıştırma", () => {
  assert.equal(bearer("Bearer abc"), "abc");
  assert.equal(bearer("bearer   abc "), "abc");
  assert.equal(bearer("Basic abc"), null);
  assert.equal(bearer("Bearer a b"), null);
  assert.equal(bearer(null), null);
});

test("CORS: yalnızca eklenti kaynakları", () => {
  assert.equal(isExtensionOrigin("chrome-extension://abcdefghijklmnopabcdefghijklmnop"), true);
  assert.equal(isExtensionOrigin("chrome-extension://abc"), false);
  assert.equal(isExtensionOrigin("https://evil.example"), false);
  assert.equal(isExtensionOrigin("chrome-extension://abcdefghijklmnopabcdefghijklmnop.evil.com"), false);
  assert.equal(isExtensionOrigin(null), false);
});

test("trustedIp: x-real-ip önde, yoksa son vekil adımı", () => {
  const h = (o: Record<string, string>) => ({ headers: { get: (k: string) => o[k] ?? null } });
  assert.equal(trustedIp(h({ "x-real-ip": "1.2.3.4", "x-forwarded-for": "9.9.9.9, 1.2.3.4" })), "1.2.3.4");
  assert.equal(trustedIp(h({ "x-forwarded-for": "6.6.6.6, 1.2.3.4" })), "1.2.3.4");
  assert.equal(trustedIp(h({})), "bilinmiyor");
});
