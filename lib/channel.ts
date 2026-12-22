import { realtime } from "inngest";
import { reportSchema } from "./protocol";

export const bureauChannel = realtime.channel({
  name: ({ sessionId }: { sessionId: string }) => `bureau:${sessionId}`,
  topics: { report: { schema: reportSchema } },
});
