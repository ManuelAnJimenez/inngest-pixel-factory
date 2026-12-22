import { experiment, NonRetriableError, RetryAfterError } from "inngest";
import { inngest } from "./inngest";
import { factoryChannel } from "./channel";
import { calibrate, certificateSchema, consolidateStamps, correctPigment, inBounds, requestSchema, STAMPS, type Certificate, type PixelRequest, type Report } from "./protocol";

const names = {
  draft: "pixel/order.draft", order: "pixel/order.created", pigment: "pixel/pigment.prepare",
  approved: "pixel/order.approved", cancelled: "pixel/order.cancelled",
  inspection: "pixel/inspection.requested", inspected: "pixel/inspection.completed",
} as const;

function report(request: PixelRequest, stage: number, status: Report["status"], message: string, completed: number[], extra: Pick<Report, "certificate" | "stamp"> = {}): Report {
  return { requestId: request.requestId, stage, status, message, completed, at: new Date().toISOString(), ...extra };
}

export const intake = inngest.createFunction(
  { id: "intake-scanner", triggers: [{ event: names.draft }], debounce: { key: "event.data.requestId", period: "2s", timeout: "5s" } },
  async ({ event, step }) => {
    const request = requestSchema.parse(event.data);
    await step.realtime.publish("intake-cleared", factoryChannel({ sessionId: request.sessionId }).report,
      report(request, 8, "working", "Intake scanner accepted one production order after the debounce window.", [8]));
    await step.sendEvent("enter-factory", { id: `pixel-order-${request.requestId}`, name: names.order, data: request });
  },
);

export const pigmentMill = inngest.createFunction(
  { id: "pigment-mill", triggers: [{ event: names.pigment }], retries: 3, throttle: { limit: 3, period: "10s" } },
  async ({ event, step, attempt }) => {
    const request = requestSchema.parse(event.data);
    const channel = factoryChannel({ sessionId: request.sessionId });
    await step.realtime.publish("smelter-admitted", channel.report, report(request, 7, "working", "Smelter queue admitted the pigment job. Three lab starts allowed per ten seconds.", [8, 10, 6, 1, 2, 7]));
    const supply = await step.run("allocate-pigment", () => ({ batchId: `INK-${request.requestId.slice(0, 8)}`, color: request.color }));
    if (request.scenario === "jammed" && attempt === 0) {
      await step.realtime.publish("furnace-jam", channel.report, report(request, 3, "working", "FURNACE JAM (injected test fault). The mill will retry in two seconds.", [8, 10, 6, 1, 2, 7]));
    }
    const pigment = await step.run("mix-pigment", () => {
      if (request.scenario === "jammed" && attempt === 0) throw new RetryAfterError("Injected temporary pigment feed jam", "2s");
      return { ...supply, attempts: attempt + 1 };
    });
    return pigment;
  },
);

export const production = inngest.createFunction(
  {
    id: "pixel-production", triggers: [{ event: names.order }],
    concurrency: [{ limit: 5 }, { key: "event.data.sessionId", limit: 1 }],
    priority: { run: "event.data.priority == 'urgent' ? 120 : 0" },
    cancelOn: [{ event: names.cancelled, if: "async.data.requestId == event.data.requestId && async.data.sessionId == event.data.sessionId" }],
    retries: 2,
    onFailure: async ({ event, error, step }) => {
      const parsed = requestSchema.safeParse(event.data.event.data);
      if (!parsed.success) return;
      const request = parsed.data;
      const rejected = !inBounds(request.x, request.y);
      await step.realtime.publish("production-failed", factoryChannel({ sessionId: request.sessionId }).report,
        report(request, 2, rejected ? "denied" : "failed", rejected ? "Order rejected: the requested coordinate is outside the canvas. No retry." : `Production stopped: ${error.message.slice(0, 160)}`, [8, 10, 6, 1]));
    },
  },
  async ({ event, step, group }) => {
    const request = requestSchema.parse(event.data);
    const channel = factoryChannel({ sessionId: request.sessionId });
    const done = [8, 10];
    await step.realtime.publish("priority-admitted", channel.report, report(request, 10, "working", `${request.priority === "urgent" ? "Express" : "Standard"} rail admitted the order.`, [...done]));
    done.push(6);
    await step.realtime.publish("lane-assigned", channel.report, report(request, 6, "working", "Lane sorter assigned this browser session its own execution lane.", [...done]));
    const serial = await step.run("press-order-serial", () => `PX-${request.requestId.slice(0, 8).toUpperCase()}`);
    done.push(1);
    await step.realtime.publish("order-pressed", channel.report, report(request, 1, "working", `${serial} pressed into the durable registry.`, [...done]));

    await step.run("validate-target-coordinate", () => {
      if (!inBounds(request.x, request.y)) throw new NonRetriableError("Destination coordinate is outside the 32 × 32 canvas");
      return { x: request.x, y: request.y, pixels: 1 };
    });
    done.push(2);
    await step.realtime.publish("reject-gate-passed", channel.report, report(request, 2, "working", `Coordinate (${request.x}, ${request.y}) is valid. Exactly one pixel authorized for production.`, [...done]));

    const pigment = await step.invoke("prepare-pigment", { function: pigmentMill, data: request });
    done.push(7, 3);
    await step.realtime.publish("pigment-ready", channel.report, report(request, 3, "working", `${pigment.batchId} mixed in ${pigment.attempts} attempt${pigment.attempts === 1 ? "" : "s"}.`, [...done]));
    const [approval] = await Promise.all([
      step.waitForEvent("wait-operator-approval", { event: names.approved, if: "async.data.requestId == event.data.requestId && async.data.sessionId == event.data.sessionId", timeout: "3m" }),
      step.realtime.publish("operator-required", channel.report, report(request, 4, "waiting", "Production paused at the control booth. Operator approval required.", [...done])),
    ]);
    if (!approval) {
      await step.realtime.publish("approval-expired", channel.report, report(request, 4, "denied", "Operator approval expired. Start a new order.", [...done]));
      return { status: "expired", serial };
    }
    done.push(4);
    await step.realtime.publish("cooling-started", channel.report, report(request, 5, "working", "Operator approved. Cooling the pigment for five seconds; emergency stop remains available.", [...done]));
    await step.sleep("cooling-cycle", "5s");
    done.push(5);

    const { result, variant, experimentRef } = await group.experiment("pigment-calibration", {
      variants: {
        precision: () => step.run("mix-precision", () => calibrate(pigment.color, "precision")),
        quantized: () => step.run("mix-quantized", () => calibrate(pigment.color, "quantized")),
      },
      select: experiment.weighted({ precision: 50, quantized: 50 }),
    });
    await step.score("color-accuracy", { name: "rgb-accuracy", value: result.score / 100 });
    if (!process.env.INNGEST_DEV || process.env.INNGEST_DEV === "0") {
      await inngest.score.experiment({ name: "pigment-recipe-accuracy", value: result.score / 100, experiment: experimentRef });
    }
    const corrected = await step.run("correct-final-pigment", () => correctPigment(request.color, result.mixedColor));
    done.push(12);
    await step.realtime.publish("recipe-tested", channel.report, report(request, 12, "working", `${variant} recipe scored ${result.score}/100 (RGB error ${result.delta}). Final pigment corrected to ${corrected}.`, [...done]));

    const candidate = { serial, pixels: [{ color: corrected, x: request.x, y: request.y }], recipe: result, attempts: pigment.attempts, stamps: [], elapsedMs: 0 } satisfies Certificate;
    await step.realtime.publish("inspection-dispatched", channel.report, report(request, 9, "working", "Dispatching three independent quality-control runs: position, pigment and pixel count.", [...done]));
    done.push(9);
    await step.sendEvent("fan-out-inspections", STAMPS.map((stamp) => ({
      id: `pixel-${request.requestId}-${stamp}`, name: names.inspection, data: { ...request, stamp, candidate, completed: [...done] },
    })));
    return { serial, status: "inspection", recipe: result };
  },
);

export const qualityControl = inngest.createFunction(
  { id: "independent-quality-inspector", triggers: [{ event: names.inspection }] },
  async ({ event, step }) => {
    const request = requestSchema.parse(event.data);
    const candidate = certificateSchema.parse(event.data.candidate);
    const stamp = event.data.stamp as Certificate["stamps"][number];
    const inspection = await step.run("inspect-one-property", () => {
      const [pixel] = candidate.pixels;
      const tests = { position: inBounds(pixel.x, pixel.y) && pixel.x === request.x && pixel.y === request.y, pigment: pixel.color === request.color, "single-pixel": candidate.pixels.length === 1 };
      if (!STAMPS.includes(stamp) || !tests[stamp]) throw new NonRetriableError("Quality-control rejection");
      return { stamp, accepted: true };
    });
    await step.realtime.publish(`inspection-${stamp}`, factoryChannel({ sessionId: request.sessionId }).report,
      report(request, 11, "working", `QC ${stamp}: accepted. Waiting for the consolidated batch.`, event.data.completed, { stamp }));
    await step.sendEvent("send-inspection-to-crane", { id: `pixel-inspected-${request.requestId}-${stamp}`, name: names.inspected, data: { ...event.data, stamp: inspection.stamp } });
    return inspection;
  },
);

export const assembly = inngest.createFunction(
  { id: "assembly-crane", triggers: [{ event: names.inspected }], batchEvents: { key: "event.data.requestId", maxSize: 3, timeout: "15s" } },
  async ({ events, step }) => {
    const initial = events[0].data;
    const request = requestSchema.parse(initial);
    const certificate = await step.run("commit-single-pixel", () => {
      const stamps = events.map((item) => item.data.stamp);
      if (!consolidateStamps(stamps)) throw new NonRetriableError("Incomplete inspection batch");
      return certificateSchema.parse({ ...initial.candidate, stamps, elapsedMs: Math.max(0, Date.now() - Date.parse(request.submittedAt)) });
    });
    await step.realtime.publish("pixel-committed", factoryChannel({ sessionId: request.sessionId }).report,
      report(request, 11, "finished", `Three independent checks, one batch commit. Pixel (${certificate.pixels[0].x}, ${certificate.pixels[0].y}) painted ${certificate.pixels[0].color}.`, [...new Set([...(initial.completed as number[]), 11])], { certificate }));
    return certificate;
  },
);

export const emergencyStop = inngest.createFunction(
  { id: "emergency-stop", triggers: [{ event: names.cancelled }] },
  async ({ event, step }) => {
    const request = requestSchema.parse(event.data);
    await step.realtime.publish("line-stopped", factoryChannel({ sessionId: request.sessionId }).report, report(request, 5, "cancelled", "Emergency stop accepted. No pixel was painted.", []));
  },
);

export const functions = [intake, pigmentMill, production, qualityControl, assembly, emergencyStop];
