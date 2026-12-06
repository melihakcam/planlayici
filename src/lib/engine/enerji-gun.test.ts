import test from "node:test";
import assert from "node:assert/strict";
import { derinErken, enerjiDerin, enerjiSiniri, uykuIliskisi } from "./enerji-gun.ts";

test("yorgun günde kapasite %20 düşer ve derin iş öğleden sonraya kalır", () => {
  assert.equal(enerjiSiniri("yorgun", 100), 80);
  assert.equal(enerjiSiniri("normal", 100), 100);
  assert.equal(enerjiSiniri("zinde", null), null);
  assert.deepEqual(enerjiDerin("yorgun", [{ startHour: 9, hours: 3 }]), [{ startHour: 14, hours: 5 }]);
  assert.equal(derinErken("yorgun", new Date(2026, 11, 7, 10).getTime()), true);
});

test("zinde günde derin iş sabaha alınabilir", () => {
  assert.equal(enerjiDerin("zinde", [{ startHour: 19, hours: 2 }])[0].startHour, 8);
});

test("uyku ilişkisi yeterli veriyle gösterilir", () => {
  assert.equal(uykuIliskisi([{ enerji: "zinde", uykuSaat: 8 }]), null);
  const k = [8, 8, 8].map((uykuSaat) => ({ enerji: "zinde" as const, uykuSaat }));
  assert.match(uykuIliskisi([...k, { enerji: "yorgun", uykuSaat: 5 }, { enerji: "yorgun", uykuSaat: 6 }])!, /Zinde: 8\.0 sa · Yorgun: 5\.5 sa/);
});
