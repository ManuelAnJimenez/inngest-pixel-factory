import { realtime } from "inngest";
import { reportSchema } from "./protocol";

export const factoryChannel = realtime.channel({
  name: ({ sessionId }: { sessionId: string }) => `pixel-factory:${sessionId}`,
  topics: { report: { schema: reportSchema } },
});
