# Bureau of the Boop 🦆

One rubber duck. One squeak. Twelve departments.

The Bureau is a fictional municipal agency that demands a full workflow before granting permission to squeak a rubber duck once. A citizen files a permit, waits for an acoustic laboratory, signs the request, waits through a ceremonial cooling period, and receives a stamped certificate before the browser synthesizes a single squeak. The dashboard streams real workflow reports from Inngest.

Created for the [12 Days of [weird] Workflows build-a-thon](https://www.inngest.com/12-days-of-workflows).

**[Live public demo](https://inngest-boop-bureau.vercel.app)**

![A completed permit with all twelve mechanisms received from Inngest Cloud](docs/demo.png)

## Try the bureau

- File a normal permit with three impatient submissions enabled. Sign when requested, wait for the completed permit, then release the sound. The final inspector batch can take up to 30 seconds.
- Select **Calibration jam** for a deliberately injected temporary error that the real Inngest retry machinery recovers from.
- Select **Illegal double squeak** to observe a terminal policy rejection.
- Revoke a permit during signature or cooling-off. The cancellation event stops the parent workflow.

The duck, calibration service, and bureaucracy are fictional. The event delivery, orchestration, step execution, retry, batching, and live reports are implemented by Inngest. The acoustic evaluation measures how closely each synthetic recipe matches the department's target (500 Hz and 320 ms). It requires no AI API account or microphone.

## All twelve primitives

The orchestration is in [`lib/functions.ts`](lib/functions.ts).

| Day | Inngest primitive | Implementation |
| --- | --- | --- |
| 1 | Durable steps | `step.run` records a stable application serial before an invoked calibration can fail. |
| 2 | Fail fast | `NonRetriableError` rejects the illegal double squeak. |
| 3 | Invoke | `step.invoke` calls the acoustic lab and awaits its result. |
| 4 | Wait for event | `step.waitForEvent` waits for the matching human signature. |
| 5 | Sleep and cancel | `step.sleep` creates the cooling period; `cancelOn` matches the revocation. |
| 6 | Concurrency keys | One executing step per browser session, capped globally. |
| 7 | Throttling | The acoustic lab may begin three runs per ten seconds. |
| 8 | Debounce | Consecutive draft events with one permit ID collapse within a two-second window. |
| 9 | Fan-out | `step.sendEvent` dispatches three separate inspector events. |
| 10 | Priority | Emergency permits receive a higher queue priority. |
| 11 | Batching | `batchEvents` receives the three independently inspected stamps and archives them in one durable operation. |
| 12 | Agent Evals | `group.experiment` chooses a sound recipe variant; `step.score` evaluates it and cloud experiment scores credit the selected variant. |

Realtime reports are isolated by anonymous session UUID. There is no microphone access, payment, or collection of identifying information in the application.

## Local development

Requires Node.js 24 or later.

```sh
npm ci
```

Copy `.env.example` to `.env.local`. Start the two processes in separate terminals.

```sh
npm run dev
npm run inngest
```

Open [the Bureau](http://localhost:3000) and the [local Inngest dashboard](http://localhost:8288). If the SDK is not detected automatically, synchronize `http://localhost:3000/api/inngest` from the dashboard. Cloud Agent Evals visualization requires Inngest Cloud.

```sh
npm test
npm run typecheck
npm run build
```

The four browser journeys passed against the local Inngest Dev Server and again against Inngest Cloud on the public deployment. The cloud experiment recorded both acoustic-compliance and recipe-compliance scores. Four protocol unit tests and the production build also passed.

| Cloud journey | Observed result | Evidence |
| --- | --- | --- |
| Normal permit | 12/12, three distinct stamps, sound released once | [Screenshot](docs/demo.png) |
| Emergency calibration jam | Two attempts, 12/12, sound released once | [Screenshot](docs/calibration-retry.png) |
| Illegal double squeak | Terminal policy rejection | [Screenshot](docs/denied.png) |
| Revocation | Permit revoked during the human signature wait | [Screenshot](docs/revoked.png) |

## Deployment

Deploy the Next.js app to a public HTTPS host. Configure `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` as server environment variables using your Inngest Cloud environment. Leave `INNGEST_DEV` unset. Sync the deployed `/api/inngest` endpoint in the cloud dashboard. Run one normal application on the deployed site, and inspect its actual workflow run before submitting.

## Credits

Built with Next.js, React, Web Audio, and the Inngest TypeScript SDK. The primitive sequence follows the official Inngest challenge lessons. The rubber duck and workflow scenario are original. MIT license.
