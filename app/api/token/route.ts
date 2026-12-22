import { getClientSubscriptionToken } from "inngest/react";
import { factoryChannel } from "@/lib/channel";
import { inngest } from "@/lib/inngest";
import { readSession } from "@/lib/session";

export async function POST() {
  const sessionId = await readSession();
  if (!sessionId) return Response.json({ error: "Missing browser session" }, { status: 401 });
  const token = await getClientSubscriptionToken(inngest, { channel: factoryChannel({ sessionId }), topics: ["report", "probe"] });
  return Response.json(token);
}
