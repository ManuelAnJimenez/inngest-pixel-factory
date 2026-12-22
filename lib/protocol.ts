import { z } from "zod";

export const CANVAS_SIZE = 32;
export const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/).transform((value) => value.toUpperCase());
export const requestSchema = z.object({
  requestId: z.uuid(), sessionId: z.uuid(), color: colorSchema,
  x: z.number().int().min(-1000).max(1000), y: z.number().int().min(-1000).max(1000),
  priority: z.enum(["standard", "urgent"]), scenario: z.enum(["normal", "jammed", "invalid"]),
  submittedAt: z.string().datetime(),
});
export type PixelRequest = z.infer<typeof requestSchema>;
export const STAMPS = ["position", "pigment", "single-pixel"] as const;
export const recipeSchema = z.object({
  variant: z.enum(["precision", "quantized"]), mixedColor: colorSchema,
  delta: z.number().nonnegative(), score: z.number().min(0).max(100),
});
export const certificateSchema = z.object({
  serial: z.string(), pixels: z.tuple([z.object({ color: colorSchema,
    x: z.number().int().min(0).max(CANVAS_SIZE - 1), y: z.number().int().min(0).max(CANVAS_SIZE - 1),
  })]),
  recipe: recipeSchema, attempts: z.number().int().positive(), stamps: z.array(z.enum(STAMPS)), elapsedMs: z.number().nonnegative(),
});
export type Certificate = z.infer<typeof certificateSchema>;
export const reportSchema = z.object({
  requestId: z.uuid(), stage: z.number().int().min(1).max(12),
  status: z.enum(["working", "waiting", "finished", "denied", "cancelled", "failed"]),
  message: z.string(), completed: z.array(z.number().int().min(1).max(12)), at: z.string(),
  certificate: certificateSchema.optional(), stamp: z.enum(STAMPS).optional(),
});
export type Report = z.infer<typeof reportSchema>;

export const STAGES = [
  { id: 1, title: "Order press", feature: "Durable steps", detail: "The production serial is recorded in a durable step.", machine: "press" },
  { id: 2, title: "Reject gate", feature: "Fail fast", detail: "An out-of-bounds coordinate stops production immediately.", machine: "gate" },
  { id: 3, title: "Pigment mill", feature: "Invoke", detail: "Delegate pigment preparation to a child workflow.", machine: "mill" },
  { id: 4, title: "Control booth", feature: "Wait for event", detail: "A real human approval event unlocks the production line.", machine: "booth" },
  { id: 5, title: "Cooling chamber", feature: "Sleep & cancel", detail: "A durable countdown can be interrupted by cancellation.", machine: "cooler" },
  { id: 6, title: "Lane sorter", feature: "Concurrency keys", detail: "One executing factory step per browser session.", machine: "sorter" },
  { id: 7, title: "Smelter queue", feature: "Throttling", detail: "Limit pigment lab starts to three per ten seconds.", machine: "furnace" },
  { id: 8, title: "Intake scanner", feature: "Debounce", detail: "Three impatient submissions collapse into one order.", machine: "scanner" },
  { id: 9, title: "Inspection hub", feature: "Fan-out", detail: "Three independent quality-control runs check the pixel.", machine: "hub" },
  { id: 10, title: "Express rail", feature: "Priority", detail: "Emergency pigment receives higher queue priority.", machine: "rail" },
  { id: 11, title: "Assembly crane", feature: "Batching", detail: "Gather three inspection records into one pixel commit.", machine: "crane" },
  { id: 12, title: "Color laboratory", feature: "Agent Evals", detail: "A/B test two pigment recipes and score RGB accuracy.", machine: "lab" },
] as const;
export const FLOW_ORDER = [8, 10, 6, 1, 2, 7, 3, 4, 5, 12, 9, 11] as const;

export function inBounds(x: number, y: number) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < CANVAS_SIZE && y < CANVAS_SIZE;
}

export function rgb(hex: string) {
  return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
}

export function calibrate(color: string, variant: Certificate["recipe"]["variant"]) {
  const channels = rgb(color);
  const mixed = variant === "precision" ? channels : channels.map((channel) => Math.round(channel / 17) * 17);
  const mixedColor = `#${mixed.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  const delta = Math.round(Math.hypot(...channels.map((channel, index) => channel - mixed[index])) * 100) / 100;
  return { variant, mixedColor, delta, score: Math.round(Math.max(0, 1 - delta / 32) * 100) };
}

export function correctPigment(targetColor: string, mixedColor: string) {
  const target = rgb(targetColor), mixed = rgb(mixedColor);
  const corrected = mixed.map((channel, index) => channel + (target[index] - channel));
  return `#${corrected.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

export function consolidateStamps(stamps: string[]) {
  return stamps.length === STAMPS.length && STAMPS.every((stamp) => stamps.includes(stamp));
}
