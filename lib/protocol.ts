import { z } from "zod";

export const requestSchema = z.object({
  requestId: z.uuid(),
  sessionId: z.uuid(),
  priority: z.enum(["standard", "urgent"]),
  scenario: z.enum(["normal", "jammed", "double"]),
});

export type BoopRequest = z.infer<typeof requestSchema>;

export const reportSchema = z.object({
  requestId: z.uuid(),
  stage: z.number().int().min(0).max(12),
  status: z.enum(["working", "waiting", "finished", "denied", "cancelled", "failed"]),
  message: z.string(),
  completed: z.array(z.number().int().min(1).max(12)),
  at: z.string(),
  certificate: z.object({
    serial: z.string(),
    variant: z.enum(["classic", "chirp"]),
    pitch: z.number(),
    durationMs: z.number(),
    stamps: z.array(z.string()),
    score: z.number(),
  }).optional(),
});

export type Report = z.infer<typeof reportSchema>;
export type Certificate = NonNullable<Report["certificate"]>;

export const STAGES = [
  { id: 1, title: "File the paperwork", feature: "Durable steps", detail: "Record the application once, even through retries." },
  { id: 2, title: "Enforce the one-boop law", feature: "Fail fast", detail: "Reject an illegal double squeak immediately." },
  { id: 3, title: "Call the acoustic lab", feature: "Invoke", detail: "Delegate calibration to a separate workflow." },
  { id: 4, title: "Obtain a human signature", feature: "Wait for event", detail: "An authorized human must approve the permit." },
  { id: 5, title: "Observe a ceremonial delay", feature: "Sleep & cancel", detail: "Wait three seconds; revoke the permit if cancelled." },
  { id: 6, title: "Assign an inspector lane", feature: "Concurrency keys", detail: "One executing workflow step per browser session." },
  { id: 7, title: "Protect the squeak lab", feature: "Throttling", detail: "Restrict how often calibration can begin." },
  { id: 8, title: "Wait for impatient clicking", feature: "Debounce", detail: "Collapse repeated drafts into one application." },
  { id: 9, title: "Dispatch the rubber inspectors", feature: "Fan-out", detail: "Distribute three independent stamp events." },
  { id: 10, title: "Process the priority queue", feature: "Priority", detail: "Emergency squeaks move ahead of ordinary requests." },
  { id: 11, title: "Consolidate the three stamps", feature: "Batching", detail: "One consolidated permit after three distinct records." },
  { id: 12, title: "Evaluate the sound recipe", feature: "Agent Evals", detail: "Compare two recipes and score duration/pitch compliance." },
] as const;

export function calibrate(variant: Certificate["variant"]) {
  return variant === "classic" ? { pitch: 500, durationMs: 320 } : { pitch: 610, durationMs: 260 };
}

export function evaluateRecipe(recipe: { pitch: number; durationMs: number }) {
  const withinPitch = recipe.pitch >= 400 && recipe.pitch <= 700;
  const withinDuration = recipe.durationMs >= 200 && recipe.durationMs <= 450;
  const pitchScore = withinPitch ? Math.round(50 * (1 - Math.abs(recipe.pitch - 500) / 300)) : 0;
  const durationScore = withinDuration ? Math.round(50 * (1 - Math.abs(recipe.durationMs - 320) / 250)) : 0;
  return pitchScore + durationScore;
}

export const STAMPS = ["acoustic", "rubber", "paperwork"] as const;

export function consolidateStamps(stamps: string[]) {
  const unique = [...new Set(stamps)];
  return STAMPS.every((stamp) => unique.includes(stamp)) && unique.length === 3;
}
