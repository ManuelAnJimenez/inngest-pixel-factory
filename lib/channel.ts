import { realtime } from "inngest";
import { z } from "zod";
import { reportSchema } from "./protocol";

export const factoryChannel = realtime.channel({
  name: ({ sessionId }: { sessionId: string }) => `pixel-factory:${sessionId}`,
  topics: { report: { schema: reportSchema }, probe: { schema: z.object({ requestId: z.uuid() }) } },
});
