import test from "node:test";
import assert from "node:assert/strict";
import { calibrate, consolidateStamps, correctPigment, inBounds, requestSchema, STAMPS, STAGES, FLOW_ORDER, certificateSchema } from "../lib/protocol.ts";

test("factory has each required primitive in its actual workflow order", () => {
  assert.deepEqual(STAGES.map((item) => item.id), Array.from({ length: 12 }, (_, i) => i + 1));
  assert.deepEqual([...FLOW_ORDER].sort((a, b) => a - b), STAGES.map((item) => item.id));
});

test("only three distinct recognized QC stamps form the final batch", () => {
  assert.equal(consolidateStamps([...STAMPS]), true);
  assert.equal(consolidateStamps(["position", "position", "pigment"]), false);
  assert.equal(consolidateStamps([...STAMPS, "unknown"]), false);
  assert.equal(consolidateStamps([]), false);
});

test("color recipes produce measured RGB differences and scores", () => {
  assert.deepEqual(calibrate("#FFB250", "precision"), { variant: "precision", mixedColor: "#FFB250", delta: 0, score: 100 });
  const result = calibrate("#FFB250", "quantized");
  assert.equal(result.mixedColor, "#FFAA55");
  assert.ok(result.score < 100 && result.score > 0);
  assert.equal(correctPigment("#FFB250", result.mixedColor), "#FFB250");
  assert.equal(calibrate("#112233", "quantized").score, 100);
});

test("bounds permit one actual raster address and reject invalid coordinates", () => {
  assert.equal(inBounds(0, 0), true); assert.equal(inBounds(31, 31), true);
  assert.equal(inBounds(32, 16), false); assert.equal(inBounds(-1, 0), false);
  assert.equal(inBounds(1.5, 2), false);
});

test("requests accept valid metadata and reject malformed input; certificate requires bounded coordinates", () => {
  const request = { requestId: crypto.randomUUID(), sessionId: crypto.randomUUID(), priority: "urgent", scenario: "normal", color: "#ffaa44", x: 16, y: 16, submittedAt: new Date().toISOString() };
  assert.equal(requestSchema.parse(request).color, "#FFAA44");
  assert.equal(requestSchema.safeParse({ ...request, color: "red" }).success, false);
  assert.equal(requestSchema.safeParse({ ...request, scenario: "unknown" }).success, false);
  const certificate = { serial: "PX", pixels: [{ color: "#FFAA44", x: 32, y: 16 }], recipe: calibrate("#FFAA44", "precision"), stamps: [...STAMPS], attempts: 1, elapsedMs: 100 };
  assert.equal(certificateSchema.safeParse(certificate).success, false);
  assert.equal(certificateSchema.safeParse({ ...certificate, pixels: [{ color: "#FFAA44", x: 1, y: 1 }, { color: "#FFAA44", x: 1, y: 2 }] }).success, false);
});
