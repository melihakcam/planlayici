import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { intersectSlots, ortakParca } from "./ortak.ts";

const at = (h: number, m = 0) => new Date(2026, 2, 4, h, m).getTime();
const s = (a: number, b: number) => ({ start: at(a), end: at(b) });

test("yalnızca ikisinin de boş olduğu aralıklar kalır", () => {
  assert.deepEqual(intersectSlots([s(9, 12), s(14, 18)], [s(11, 15), s(17, 20)]), [s(11, 12), s(14, 15), s(17, 18)]);
  assert.deepEqual(intersectSlots([s(9, 10)], [s(10, 11)]), []);
});

test("ortak iş, süresi sığan ilk ortak aralığa konur", () => {
  const ortak = [{ start: at(10), end: at(10, 30) }, s(15, 17)];
  assert.deepEqual(ortakParca(s(9, 18), ortak, 3_600_000), s(15, 17));
  assert.equal(ortakParca(s(9, 12), ortak, 3_600_000), null);
});
