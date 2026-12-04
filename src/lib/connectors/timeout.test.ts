import test from "node:test";
import assert from "node:assert/strict";
import { SYNC_TIMEOUT_MS, syncTimeoutFor, withTimeout } from "./timeout.ts";

test("syncTimeoutFor: kalan bütçeyi aşmaz", () => {
  assert.equal(syncTimeoutFor(60_000), SYNC_TIMEOUT_MS);
  assert.equal(syncTimeoutFor(3_000), 3_000);
  assert.equal(syncTimeoutFor(-5), 1);
});

test("withTimeout: süre dolunca iptal eder ve hata verir", async () => {
  let aborted = false;
  await assert.rejects(
    withTimeout((signal) => new Promise<never>(() => signal.addEventListener("abort", () => (aborted = true))), 20),
    /zaman aşımı/,
  );
  assert.equal(aborted, true);
});

test("withTimeout: erken biterse sonucu döner", async () => {
  assert.equal(await withTimeout(async () => 7, 1000), 7);
});
