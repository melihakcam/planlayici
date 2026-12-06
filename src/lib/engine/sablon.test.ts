import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { derinSaatler, gunSiniri, HAZIR_SABLONLAR, sablonCikislari, sablonDolu, sablonIcerik, sablonsuz } from "./sablon.ts";

const at = (d: number, h: number, m = 0) => new Date(2026, 2, d, h, m).getTime();
const days = (content: unknown) => new Map([["2026-03-04", sablonIcerik(content)]]);

test("sabit bloklar o günün dolu aralıkları olur; gece bloğu ertesi güne sarkar", () => {
  const d = days({ blocks: [{ kind: "vardiya", start: "22:00", end: "06:00" }] });
  assert.deepEqual(sablonDolu(d), [{ start: at(4, 22), end: at(5, 6) }]);
});

test("şablonlu günde haftalık ders ve mesai blokları sayılmaz", () => {
  const slots = [{ start: at(4, 9), end: at(4, 10) }, { start: at(5, 9), end: at(5, 10) }];
  assert.deepEqual(sablonsuz(slots, days(HAZIR_SABLONLAR[2])), [slots[1]]);
});

test("çıkış, ders ya da vardiyadan önceki yol bloğunun başıdır", () => {
  const [c, ...rest] = sablonCikislari(days(HAZIR_SABLONLAR[0]));
  assert.equal(rest.length, 0);
  assert.deepEqual([c.kind, c.leaveMs, c.startMs], ["vardiya", at(4, 8, 15), at(4, 9)]);
});

test("kapasite ve derin iş saatleri şablondan gelir, boşsa ayarlara düşer", () => {
  const s = sablonIcerik({ capacityMin: 0, deep: [{ startHour: 20, hours: 2 }] });
  assert.equal(gunSiniri(s, 240), 0);
  assert.equal(gunSiniri(sablonIcerik({}), 240), 240 * 60_000);
  assert.equal(gunSiniri(undefined, 0), null);
  const learned = [{ startHour: 9, hours: 3 }];
  assert.deepEqual(derinSaatler(s, learned), [{ startHour: 20, hours: 2 }]);
  assert.deepEqual(derinSaatler(undefined, learned), learned);
});

test("geçersiz blok, saat ve sayılar atılır", () => {
  const s = sablonIcerik({
    blocks: [{ kind: "uyku", start: "10:00", end: "11:00" }, { kind: "ders", start: "25:00", end: "26:00" }],
    capacityMin: "abc",
    deep: [{ startHour: 30, hours: 2 }],
  });
  assert.deepEqual(s, { blocks: [{ kind: "diger", start: "10:00", end: "11:00" }], capacityMin: null, deep: [] });
});
