import { experiment, NonRetriableError, RetryAfterError } from "inngest";
import { inngest } from "./inngest";
import { bureauChannel } from "./channel";
import { calibrate, consolidateStamps, evaluateRecipe, requestSchema, STAMPS, type BoopRequest, type Certificate, type Report } from "./protocol";

const names = {
  draft: "bureau/permit.draft",
  file: "bureau/permit.filed",
  calibrate: "bureau/squeak.calibrate",
  approved: "bureau/permit.approved",
  cancelled: "bureau/permit.revoked",
  stamp: "bureau/stamp.issued",
  inspected: "bureau/stamp.inspected",
} as const;

function report(request: BoopRequest, stage: number, status: Report["status"], message: string, completed: number[], certificate?: Certificate): Report {
  return { requestId: request.requestId, stage, status, message, completed, at: new Date().toISOString(), ...(certificate ? { certificate } : {}) };
}

export const fileDraft = inngest.createFunction(
  { id: "debounce-permit-drafts", triggers: [{ event: names.draft }], debounce: { key: "event.data.requestId", period: "2s", timeout: "5s" } },
  async ({ event, step }) => {
    const request = requestSchema.parse(event.data);
    const channel = bureauChannel({ sessionId: request.sessionId });
    await step.realtime.publish("debounced", channel.report, report(request, 8, "working", "The inbox is finally quiet. One application retained.", [8]));
    await step.sendEvent("issue-file", { id: `file-${request.requestId}`, name: names.file, data: request });
  },
);

export const acousticLab = inngest.createFunction(
  { id: "acoustic-calibration-lab", triggers: [{ event: names.calibrate }], retries: 3, throttle: { limit: 3, period: "10s" } },
  async ({ event, step, attempt }) => {
    const request = requestSchema.parse(event.data);
    const channel = bureauChannel({ sessionId: request.sessionId });
    const equipment = await step.run("register-equipment", () => ({ instrument: "QUACK-9000", calibrationId: `CAL-${request.requestId.slice(0, 8)}` }));
    if (request.scenario === "jammed" && attempt === 0) {
      await step.realtime.publish("simulated-jam", channel.report, report(request, 7, "working", "TEST MODE: the simulated calibration service returned a temporary error. Inngest will retry it.", [8, 6, 10, 1, 2]));
    }
    const calibration = await step.run("calibrate-instrument", () => {
      if (request.scenario === "jammed" && attempt === 0) throw new RetryAfterError("Simulated temporary calibration jam", "2s");
      return { healthy: true, attempt };
    });
    return { ...equipment, attempts: calibration.attempt + 1 };
  },
);

export const permit = inngest.createFunction(
  {
    id: "one-boop-permit",
    triggers: [{ event: names.file }],
    concurrency: [{ limit: 5 }, { key: "event.data.sessionId", limit: 1 }],
    priority: { run: "event.data.priority == 'urgent' ? 120 : 0" },
    cancelOn: [{ event: names.cancelled, if: "async.data.requestId == event.data.requestId && async.data.sessionId == event.data.sessionId" }],
    retries: 2,
    onFailure: async ({ event, error, step }) => {
      const parsed = requestSchema.safeParse(event.data.event.data);
      if (!parsed.success) return;
      const request = parsed.data;
      await step.realtime.publish("notify-failure", bureauChannel({ sessionId: request.sessionId }).report,
        report(request, 2, request.scenario === "double" ? "denied" : "failed", request.scenario === "double" ? "Denied: ordinance 1 forbids double squeaks. No retry." : `Workflow stopped: ${error.message.slice(0, 160)}`, [8, 6, 10, 1]));
    },
  },
  async ({ event, step, group }) => {
    const request = requestSchema.parse(event.data);
    const channel = bureauChannel({ sessionId: request.sessionId });
    const done = [8, 6, 10];
    await step.realtime.publish("queue-admitted", channel.report, report(request, 10, "working", `Admitted to the ${request.priority} queue and assigned one inspector lane.`, [...done]));
    const serial = await step.run("record-durable-application", () => `BP-${request.requestId.slice(0, 8).toUpperCase()}`);
    done.push(1);
    await step.realtime.publish("application-recorded", channel.report, report(request, 1, "working", `${serial} filed. The registry will be reused on retry.`, [...done]));
    await step.run("check-boop-ordinance", () => {
      if (request.scenario === "double") throw new NonRetriableError("Two squeaks are forbidden by ordinance 1");
      return true;
    });
    done.push(2);
    await step.realtime.publish("ordinance-checked", channel.report, report(request, 2, "working", "Application requests exactly one squeak.", [...done]));

    const lab = await step.invoke("summon-acoustic-lab", { function: acousticLab, data: request });
    done.push(3, 7);
    await step.realtime.publish("calibration-complete", channel.report, report(request, 3, "working", `${lab.instrument} calibrated in ${lab.attempts} attempt${lab.attempts === 1 ? "" : "s"}.`, [...done]));

    const [approval] = await Promise.all([
      step.waitForEvent("await-human-signature", { event: names.approved, if: "async.data.requestId == event.data.requestId && async.data.sessionId == event.data.sessionId", timeout: "3m" }),
      step.realtime.publish("signature-required", channel.report, report(request, 4, "waiting", "The Chief Rubber Officer awaits your signature.", [...done])),
    ]);
    if (!approval) {
      await step.realtime.publish("expired", channel.report, report(request, 4, "denied", "The signature window expired. Refile a fresh permit.", [...done]));
      return { status: "expired", serial };
    }
    done.push(4);
    await step.realtime.publish("approved", channel.report, report(request, 5, "working", "Signature verified. Three ceremonial seconds before the squeak.", [...done]));
    await step.sleep("ceremonial-cooling-off", "3s");
    done.push(5);

    const { result, variant, experimentRef } = await group.experiment("squeak-recipe", {
      variants: {
        classic: () => step.run("recipe-classic", () => calibrate("classic")),
        chirp: () => step.run("recipe-chirp", () => calibrate("chirp")),
      },
      select: experiment.weighted({ classic: 50, chirp: 50 }),
    });
    const score = evaluateRecipe(result);
    await step.score("certification-score", { name: "acoustic-compliance", value: score / 100 });
    if (!process.env.INNGEST_DEV || process.env.INNGEST_DEV === "0") {
      await inngest.score.experiment({ name: "recipe-compliance", value: score / 100, experiment: experimentRef });
    }
    done.push(12);
    const certificate: Certificate = { serial, variant: variant as Certificate["variant"], ...result, stamps: [...STAMPS], score };
    await step.realtime.publish("evaluation", channel.report, report(request, 12, "working", `Recipe ${variant}: ${score}/100 against target pitch and duration.`, [...done]));
    done.push(9);
    await step.sendEvent("dispatch-three-stamps", STAMPS.map((stamp) => ({
      id: `${request.requestId}-${stamp}`, name: names.stamp, data: { ...request, stamp, certificate, completed: [...done] },
    })));
    return { status: "awaiting-archive", serial, variant, score };
  },
);

export const inspectStamp = inngest.createFunction(
  { id: "independent-stamp-inspector", triggers: [{ event: names.stamp }] },
  async ({ event, step }) => {
    const inspection = await step.run("inspect-stamp", () => ({
      requestId: event.data.requestId, stamp: event.data.stamp, accepted: STAMPS.includes(event.data.stamp),
    }));
    if (!inspection.accepted) throw new NonRetriableError("Unknown inspector stamp");
    await step.sendEvent("send-inspected-stamp-to-archive", {
      id: `inspected-${inspection.requestId}-${inspection.stamp}`, name: names.inspected, data: event.data,
    });
    return inspection;
  },
);

export const archiveStamps = inngest.createFunction(
  { id: "batch-three-stamps", triggers: [{ event: names.inspected }], batchEvents: { key: "event.data.requestId", maxSize: 3, timeout: "30s" } },
  async ({ events, step }) => {
    const initial = events[0].data;
    const request = requestSchema.parse(initial);
    const channel = bureauChannel({ sessionId: request.sessionId });
    const combined = await step.run("archive-in-one-write", () => {
      const stamps = events.map((item) => item.data.stamp as string);
      if (!consolidateStamps(stamps)) throw new NonRetriableError("Incomplete inspector batch");
      return { stamps, batchSize: events.length };
    });
    const certificate = { ...(initial.certificate as Certificate), stamps: combined.stamps };
    await step.realtime.publish("batch-complete", channel.report, report(request, 11, "finished", `Three inspectors, one batch of ${combined.batchSize}. Exactly one ceremonial squeak is authorized.`, [...new Set([...(initial.completed as number[]), 11])], certificate));
    return certificate;
  },
);

export const revokePermit = inngest.createFunction(
  { id: "revoke-permit-notice", triggers: [{ event: names.cancelled }] },
  async ({ event, step }) => {
    const request = requestSchema.parse(event.data);
    await step.realtime.publish("revocation", bureauChannel({ sessionId: request.sessionId }).report, report(request, 5, "cancelled", "Permit revoked. The ceremonial squeak was cancelled.", []));
  },
);

export const functions = [fileDraft, acousticLab, permit, inspectStamp, archiveStamps, revokePermit];
