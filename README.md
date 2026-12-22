# Pixel Factory

**A very small order.** Twelve machines, three inspectors and your signature, for a single pixel.

A twelve-station industrial production line devoted to manufacturing a single pixel on a 32 × 32 transparent canvas. Choose a pigment and a coordinate, launch the factory, authorize the process, observe the moving machines and receive one inspected pixel. The production floor reflects live reports from Inngest's workflows. The canvas really contains exactly one opaque pixel after successful production.

Created for [Inngest's 12 Days of [weird] Workflows](https://www.inngest.com/12-days-of-workflows).

**[Play the live public demo](https://inngest-pixel-factory.vercel.app)**

![23-second tour of a real Pixel Factory order, from choosing a pigment to delivering one inspected pixel](docs/factory-tour.gif)

*A real production run on Inngest Cloud, condensed to 23 seconds. [View the factory at full size](docs/order.jpg).*

## Try the factory

- Choose any RGB color and click the output monitor or edit the X/Y fields to choose a coordinate from 0 to 31. Click **Manufacture one pixel**, then **Authorize production** when the order bar asks. Wait for all 12 stations and the single-pixel result.
- **Furnace jam** injects a transient error and demonstrates durable recovery. Select **Express** to configure a higher scheduling priority.
- **Invalid order** requests column 32, outside the valid 0–31 canvas. The workflow fails fast before producing any pixel.
- **Emergency stop** cancels the order during approval or cooling. The output canvas stays empty.

The canvas animation represents actual server-reported workflow state. The machinery is fictional, the events, durable steps, retries, inspections, batching and experiment scores are real. The two deterministic pigment recipes are measured by RGB distance from the target. Inngest Agent Evals records both the run score and variant attribution. The pixel you receive is exactly what the selected recipe mixed, so the experiment has a visible outcome: the precision recipe delivers your color, the quantized one delivers its nearest budget shade.

## Twelve mechanisms

| Day | Inngest primitive | Factory implementation |
| --- | --- | --- |
| 1 | Durable steps | The order press records a stable serial with `step.run`. |
| 2 | Fail fast | The reject gate throws `NonRetriableError` for an invalid destination. |
| 3 | Invoke | `step.invoke` delegates pigment preparation to the mill workflow. |
| 4 | Wait for event | The control booth waits for an approval event matching the order and session IDs. |
| 5 | Sleep and cancel | A five-second cooling cycle is implemented with `step.sleep` and matching `cancelOn`. |
| 6 | Concurrency keys | Execution lanes are keyed by browser session with a global cap. |
| 7 | Throttling | The pigment mill starts no more than three runs per ten seconds. |
| 8 | Debounce | The intake scanner collapses repeated drafts for the same order. |
| 9 | Fan-out | Three separate quality-control runs inspect position, pigment and pixel count. |
| 10 | Priority | Express orders receive higher queue priority. |
| 11 | Batching | Three inspection records are combined into a single durable pixel commit. |
| 12 | Agent Evals | The color laboratory uses `group.experiment`, `step.score` and cloud experiment scoring. |

The orchestration is implemented in [`lib/functions.ts`](lib/functions.ts), the data contract in [`lib/protocol.ts`](lib/protocol.ts), and the animated factory in [`app/factory-scene.tsx`](app/factory-scene.tsx). No camera, microphone, or personal data is required by the factory.

## Local development

Requires Node.js 24 or later.

```sh
npm ci
```

Copy `.env.example` to `.env.local`, then start both processes in separate terminals.

```sh
npm run dev
npm run inngest
```

Open [Pixel Factory](http://localhost:3000) and the [local Inngest dashboard](http://localhost:8288). Synchronize `http://localhost:3000/api/inngest` if needed.

```sh
npm test
npm run typecheck
npm run build
```

## Verified in production

Five protocol unit tests passed, as well as type checking and the production build. All four browser journeys passed against the local Inngest Dev Server and concurrently against Inngest Cloud on the public Vercel deployment. A fifth cloud order exercised the quantized recipe. The test reads the actual RGBA raster and counts nontransparent pixels. The screenshots show the current interface and results.

| Cloud journey | Observed output | Evidence |
| --- | --- | --- |
| Normal production, blue pigment | 12/12, 3 checks, exactly one pixel at (3, 8) with RGBA (84, 183, 255, 255) | [Screenshot](docs/demo.png) |
| Express order, injected furnace jam | Two mill attempts, 12/12, exactly one pixel at (16, 16) with RGBA (255, 178, 80, 255) | [Screenshot](docs/calibration-retry.png) |
| Normal production, quantized pigment | 12/12, 3 checks, ordered `#B596F5`, delivered `#BB99EE`, exactly one pixel at (16, 16) with RGBA (187, 153, 238, 255) | [Screenshot](docs/quantized.png) |
| Out-of-bounds target | Terminal rejection, zero opaque pixels | [Screenshot](docs/denied.png) |
| Emergency stop during cooling | Cancelled, zero opaque pixels | [Screenshot](docs/revoked.png) |

In the cloud verification runs, the precision recipe scored 100/100 on `#54B7FF`, and the quantized recipe scored 70/100 on `#B596F5`. The delivered pixel matched the selected recipe in both cases. These are individual observations of the experiment.

Realtime delivery is checked before an order is submitted. A simulated missing connection response recovered on retry and created exactly one order; when both probes received no response, no order was submitted.

The mobile layout was also verified without horizontal page overflow; the factory map can be scrolled independently.

## Deployment

Set `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` on the public host. Leave `INNGEST_DEV` unset. Sync the deployed `/api/inngest` route to Inngest Cloud. Cloud Agent Evals can then record and visualize the selected recipe's score.

## Credits

Built with Next.js, React, Canvas 2D and Inngest. The industrial scene, machines and pixel production workflow were created for this entry. MIT license.
