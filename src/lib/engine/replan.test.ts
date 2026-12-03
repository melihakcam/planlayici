import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore node dosya uzantısı ister, tsc istemez
import { buildProposal } from "./replan.ts";

test("öneri: kayan bloklar görev bazında toplanır, yalnızca yanıtsızlar silinir", () => {
  const missed = [
    { eventId: "e1", taskId: "a", title: "Rapor", startMs: 2000, endMs: 3000, hasOutcome: false },
    { eventId: "e0", taskId: "a", title: "Rapor", startMs: 1000, endMs: 1500, hasOutcome: true },
    { eventId: "e2", taskId: "b", title: "Kod", startMs: 500, endMs: 900, hasOutcome: false },
  ];
  const placed = [
    { taskId: "a", title: "Rapor", start: "2026-03-05T10:00:00.000Z", end: "2026-03-05T11:00:00.000Z" },
    { taskId: "a", title: "Rapor", start: "2026-03-05T08:00:00.000Z", end: "2026-03-05T09:00:00.000Z" },
  ];
  const p = buildProposal(missed, placed, [{ taskId: "b", title: "Kod", minutesLeft: 45 }]);
  assert.equal(p.items.length, 2);
  assert.deepEqual(p.items[0].from, [1000, 2000]);
  assert.equal(p.items[0].to[0].start, "2026-03-05T08:00:00.000Z");
  assert.equal(p.items[1].unplacedMin, 45);
  assert.deepEqual(p.drops, ["e1", "e2"]);
  assert.equal(p.moved, 3);
});

test("öneri: onayda aynen uygulanacak bloklar (creates) döner", () => {
  const missed = [{ eventId: "e1", taskId: "a", title: "Rapor", startMs: 2000, endMs: 3000, hasOutcome: false }];
  const placed = [
    { taskId: "a", title: "Rapor", start: "2026-03-05T10:00:00.000Z", end: "2026-03-05T11:00:00.000Z", part: "1/2" },
    { taskId: "x", title: "Başka", start: "2026-03-05T12:00:00.000Z", end: "2026-03-05T13:00:00.000Z" },
  ];
  const p = buildProposal(missed, placed, []);
  assert.deepEqual(p.creates, [{ taskId: "a", title: "Rapor", start: "2026-03-05T10:00:00.000Z", end: "2026-03-05T11:00:00.000Z", part: "1/2" }]);
});
