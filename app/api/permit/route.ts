import { z } from "zod";
import { inngest } from "@/lib/inngest";
import { requestSchema } from "@/lib/protocol";
import { readSession } from "@/lib/session";
import { factoryChannel } from "@/lib/channel";

const bodySchema = requestSchema.omit({ sessionId: true, submittedAt: true }).extend({ action: z.enum(["probe", "launch", "approve", "cancel"]), burst: z.boolean().optional() });

export async function POST(req: Request) {
  const sessionId = await readSession();
  if (!sessionId) return Response.json({ error: "Missing browser session" }, { status: 401 });
  if (req.headers.get("sec-fetch-site") === "cross-site") return Response.json({ error: "Cross-site request refused" }, { status: 403 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid application" }, { status: 400 });
  const { action, burst, ...rest } = parsed.data;
  const request = { ...rest, sessionId, submittedAt: new Date().toISOString() };
  try {
    if (action === "probe") {
      await inngest.realtime.publish(factoryChannel({ sessionId }).probe, { requestId: request.requestId });
      return Response.json({ accepted: true });
    }
    if (action === "launch") {
      const copies = burst ? 3 : 1;
      const result = await inngest.send(Array.from({ length: copies }, (_, index) => ({ id: `${request.requestId}-draft-${index}`, name: "pixel/order.draft", data: request })));
      return Response.json({ accepted: true, events: result.ids.length });
    }
    const name = action === "approve" ? "pixel/order.approved" : "pixel/order.cancelled";
    const result = await inngest.send({ id: `${request.requestId}-${action}`, name, data: request });
    return Response.json({ accepted: true, events: result.ids.length });
  } catch (error) {
    console.error("Inngest event submission failed", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: "The workflow service is temporarily unavailable. Try again." }, { status: 503 });
  }
}
