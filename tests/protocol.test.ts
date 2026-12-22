import test from "node:test";
import assert from "node:assert/strict";
import { calibrate, consolidateStamps, evaluateRecipe, requestSchema, STAMPS, STAGES } from "../lib/protocol.ts";

test("all twelve mechanisms have their own stage", () => {
  assert.deepEqual(STAGES.map((stage) => stage.id), Array.from({ length: 12 }, (_, i) => i + 1));
});

test("only three distinct recognized inspector stamps form a complete batch", () => {
  assert.equal(consolidateStamps([...STAMPS]), true);
  assert.equal(consolidateStamps(["paperwork", "paperwork", "acoustic"]), false);
  assert.equal(consolidateStamps([...STAMPS, "unknown"]), false);
  assert.equal(consolidateStamps([]), false);
});

test("evaluation measures recipe compliance against both limits", () => {
  assert.equal(evaluateRecipe(calibrate("classic")), 100);
  assert.equal(evaluateRecipe(calibrate("chirp")), 70);
  assert.equal(evaluateRecipe({ pitch: 300, durationMs: 300 }), 46);
  assert.equal(evaluateRecipe({ pitch: 800, durationMs: 500 }), 0);
});

test("permit requests need identifiers and recognized choices", () => {
  const request = { requestId: crypto.randomUUID(), sessionId: crypto.randomUUID(), priority: "urgent", scenario: "normal" };
  assert.equal(requestSchema.safeParse(request).success, true);
  assert.equal(requestSchema.safeParse({ ...request, requestId: "no" }).success, false);
  assert.equal(requestSchema.safeParse({ ...request, scenario: "unknown" }).success, false);
});
