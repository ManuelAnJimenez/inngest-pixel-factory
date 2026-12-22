"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { useRealtime } from "inngest/react";
import { factoryChannel } from "@/lib/channel";
import { CANVAS_SIZE, STAMPS, STAGES, reportSchema, type Certificate, type PixelRequest, type Report } from "@/lib/protocol";
import { FactoryScene } from "./factory-scene";

type Mode = PixelRequest["scenario"];
type Priority = PixelRequest["priority"];
type Status = Report["status"] | "idle";
type Job = Pick<PixelRequest, "requestId" | "color" | "x" | "y" | "priority" | "scenario">;
const statusLabel: Record<Status, string> = { idle: "Ready for order", working: "Production underway", waiting: "Operator approval required", finished: "Pixel delivered", denied: "Order rejected", cancelled: "Emergency stop", failed: "Production failed" };
const palette = ["#FFB250", "#FF6A68", "#F2DD75", "#63DCAE", "#54B7FF", "#B596F5"];
const isTerminal = (state: Status) => ["finished", "denied", "cancelled", "failed"].includes(state);

function CoordinateInput({ axis, value, disabled, onChange }: { axis: "X" | "Y"; value: number; disabled: boolean; onChange: (value: number) => void }) {
  const [empty, setEmpty] = useState(false);
  return <label>
    <span>{axis}</span>
    <input type="number" aria-label={`Destination ${axis}`} min={0} max={CANVAS_SIZE - 1} step={1} inputMode="numeric" disabled={disabled}
      value={empty && !disabled ? "" : value}
      onChange={(event) => {
        setEmpty(event.target.value === "");
        const next = event.target.valueAsNumber;
        onChange(Number.isFinite(next) ? Math.max(0, Math.min(CANVAS_SIZE - 1, Math.trunc(next))) : 0);
      }}
      onBlur={() => setEmpty(false)} />
  </label>;
}

function OutputMonitor({ certificate, target, setTarget, locked, color }: { certificate?: Certificate; target: { x: number; y: number }; setTarget: (target: { x: number; y: number }) => void; locked: boolean; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const painted = certificate?.pixels[0];
  useEffect(() => {
    const context = ref.current?.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    if (painted) { context.fillStyle = painted.color; context.fillRect(painted.x, painted.y, 1, 1); }
  }, [painted]);
  function pick(event: MouseEvent<HTMLCanvasElement>) {
    if (locked) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    setTarget({ x: Math.min(31, Math.max(0, Math.floor((event.clientX - bounds.left) / bounds.width * 32))), y: Math.min(31, Math.max(0, Math.floor((event.clientY - bounds.top) / bounds.height * 32))) });
  }
  function move(event: KeyboardEvent<HTMLCanvasElement>) {
    if (locked || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    setTarget({ x: Math.max(0, Math.min(31, target.x + Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft"))), y: Math.max(0, Math.min(31, target.y + Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp"))) });
  }
  return <div className={`output-console ${certificate ? "delivered" : ""}`}>
    <div className="output-screen">
      <div className="output-monitor" style={{ "--pixel-color": color } as CSSProperties}>
        <canvas ref={ref} width={CANVAS_SIZE} height={CANVAS_SIZE} data-testid="pixel-output" tabIndex={locked ? -1 : 0} aria-label={`Pixel output canvas. ${painted ? `One pixel at ${painted.x}, ${painted.y}` : `Target at ${target.x}, ${target.y}. Click or use arrow keys to choose a position.`}`} onClick={pick} onKeyDown={move} />
        {!certificate && <span className="crosshair" style={{ left: `${target.x / 32 * 100}%`, top: `${target.y / 32 * 100}%` }} />}
      </div>
      <span className="screen-caption">32 × 32 RGBA</span>
    </div>
    <div className="output-description"><strong className="pixel-count">{certificate ? "1" : "0"}<span> of 1 pixel</span></strong><b>{certificate ? "Delivered. Look closely." : "Your canvas is empty."}</b><div className="target-detail"><span className="target-swatch" style={{ background: color }} /><span><small>You order</small>{color}</span>{painted && <><span className="target-swatch" style={{ background: painted.color }} /><span><small>You got</small>{painted.color}</span></>}</div><small>{certificate ? `At column ${painted?.x}, row ${painted?.y}. Exactly one opaque pixel on a transparent canvas.` : `Click the canvas or edit X and Y. Now: column ${target.x}, row ${target.y}.`}</small></div>
  </div>;
}

function Factory({ sessionId }: { sessionId: string }) {
  const [color, setColor] = useState("#FFB250");
  const [target, setTarget] = useState({ x: 16, y: 16 });
  const [mode, setMode] = useState<Mode>("normal");
  const [priority, setPriority] = useState<Priority>("standard");
  const [burst, setBurst] = useState(true);
  const [status, setStatus] = useState<Status>("idle");
  const [stage, setStage] = useState(0);
  const [completed, setCompleted] = useState<number[]>([]);
  const [journal, setJournal] = useState<Report[]>([]);
  const [inspections, setInspections] = useState<Certificate["stamps"]>([]);
  const [certificate, setCertificate] = useState<Certificate>();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [approvalSent, setApprovalSent] = useState(false);
  const [cancelSent, setCancelSent] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [started, setStarted] = useState(0);
  const [draftCount, setDraftCount] = useState(0);
  const [connectionEpoch, setConnectionEpoch] = useState(0);
  const [checkingConnection, setCheckingConnection] = useState(false);
  const current = useRef<Job | null>(null);
  const lastStatus = useRef<Status>("idle");
  const seen = useRef(new Set<string>());
  const journalBody = useRef<HTMLDivElement>(null);
  const pendingProbe = useRef<{ requestId: string; resolve: (received: boolean) => void } | null>(null);
  const connectionRef = useRef("");
  const lastLiveReport = useRef(0);

  const { connectionStatus, messages } = useRealtime({
    channel: factoryChannel({ sessionId }), topics: ["report", "probe"] as const, key: String(connectionEpoch), autoCloseOnTerminal: false,
    pauseOnHidden: false, historyLimit: 120, bufferInterval: 80,
    token: async () => {
      const response = await fetch("/api/token", { method: "POST" });
      if (!response.ok) throw new Error("Cannot establish the factory live connection.");
      return response.json();
    },
  });
  useEffect(() => { connectionRef.current = connectionStatus; }, [connectionStatus]);
  const probe = messages.byTopic.probe?.data;
  useEffect(() => {
    if (probe && pendingProbe.current?.requestId === probe.requestId) pendingProbe.current.resolve(true);
  }, [probe]);

  useEffect(() => {
    if (!current.current) return;
    const reports = messages.all.flatMap((item) => {
      const parsed = reportSchema.safeParse(item.data);
      if (!parsed.success) return [];
      const report = parsed.data;
      if (report.requestId !== current.current?.requestId) return [];
      const key = `${report.requestId}/${report.stage}/${report.status}/${report.message}/${report.at}`;
      if (seen.current.has(key)) return [];
      seen.current.add(key);
      return [report];
    });
    if (!reports.length) return;
    lastLiveReport.current = Date.now();
    setJournal((old) => [...old, ...reports]);
    setCompleted((old) => [...new Set([...old, ...reports.flatMap((item) => item.completed)])]);
    setInspections((old) => [...new Set([...old, ...reports.flatMap((item) => item.stamp ? [item.stamp] : []), ...reports.flatMap((item) => item.certificate?.stamps ?? [])])]);
    for (const report of reports) {
      if (isTerminal(lastStatus.current)) continue;
      lastStatus.current = report.status;
      setStatus(report.status); setStage(report.stage);
      if (report.certificate) { setCertificate(report.certificate); setElapsed(report.certificate.elapsedMs); }
    }
  }, [messages.all]);

  const active = status === "working" || status === "waiting";
  const connected = connectionStatus === "open";
  const needsApproval = status === "waiting" && !approvalSent && !cancelSent;
  const canCancel = active && (status === "waiting" || stage === 5);
  const lastMessage = journal.at(-1)?.message;
  const mixedColor = certificate?.pixels[0].color ?? journal.findLast((entry) => entry.recipe)?.recipe?.mixedColor ?? color;
  const jam = lastMessage?.includes("FURNACE JAM") ?? false;
  const step = status === "idle" ? 0 : status === "finished" ? 4 : status === "waiting" && !approvalSent ? 2 : approvalSent || completed.includes(4) ? 3 : 1;
  const stalled = active && status === "working" && !checkingConnection && started > 0 && started + elapsed - lastLiveReport.current > 35_000;
  const hint = checkingConnection ? "Confirming that the browser receives live reports before opening your order."
    : status === "idle" ? "Pick a color and a spot on the canvas, then start the line."
    : needsApproval ? "Control booth is paused. Click Authorize production to continue within 3 minutes."
    : status === "waiting" && approvalSent ? "Signature sent. Waiting for the control booth to resume."
    : status === "finished" ? "Your pixel is on the canvas."
    : isTerminal(status) ? lastMessage ?? statusLabel[status]
    : stalled ? "No recent live report. Reconnect the feed or start a fresh order." : "Working. Some stations take about 10 seconds to report back.";
  useEffect(() => { if (journalBody.current) journalBody.current.scrollTop = journalBody.current.scrollHeight; }, [journal]);
  useEffect(() => {
    if (!active || !started) return;
    const timer = setInterval(() => setElapsed(Date.now() - started), 200);
    return () => clearInterval(timer);
  }, [active, started]);

  async function action(kind: "launch" | "approve" | "cancel", job: Job) {
    setBusy(true); setProblem("");
    if (kind === "approve") setApprovalSent(true);
    if (kind === "cancel") setCancelSent(true);
    try {
      const response = await fetch("/api/permit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...job, action: kind, burst }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Request failed");
      if (kind === "launch") setDraftCount(result.events);
      setJournal((old) => [...old, { requestId: job.requestId, stage: kind === "launch" ? 8 : kind === "approve" ? 4 : 5, status: "working", completed: [], at: new Date().toISOString(), message: kind === "launch" ? `${result.events} draft events accepted by Inngest. Intake debounce window opened.` : kind === "approve" ? "Operator approval event accepted by Inngest." : "Emergency-stop event accepted by Inngest." }]);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Unexpected production error.");
      if (kind === "launch") { setStatus("failed"); lastStatus.current = "failed"; }
      if (kind === "approve") setApprovalSent(false);
      if (kind === "cancel") setCancelSent(false);
    } finally { setBusy(false); }
  }

  async function confirmLiveConnection(job: Job) {
    const requestId = crypto.randomUUID();
    const received = new Promise<boolean>((resolve) => {
      pendingProbe.current = { requestId, resolve };
    });
    const timer = setTimeout(() => pendingProbe.current?.requestId === requestId && pendingProbe.current.resolve(false), 6000);
    void fetch("/api/permit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...job, requestId, action: "probe" }) })
      .then((response) => { if (!response.ok && pendingProbe.current?.requestId === requestId) pendingProbe.current.resolve(false); })
      .catch(() => { if (pendingProbe.current?.requestId === requestId) pendingProbe.current.resolve(false); });
    const result = await received;
    clearTimeout(timer);
    if (pendingProbe.current?.requestId === requestId) pendingProbe.current = null;
    return result;
  }

  async function launch() {
    const job: Job = { requestId: crypto.randomUUID(), color, x: mode === "invalid" ? 32 : target.x, y: target.y, scenario: mode, priority };
    current.current = job; seen.current.clear(); lastStatus.current = "working";
    setStage(8); setStatus("working"); setCompleted([]); setInspections([]); setJournal([]); setCertificate(undefined);
    setApprovalSent(false); setCancelSent(false); setElapsed(0); setStarted(0); setDraftCount(0);
    setBusy(true); setProblem(""); setCheckingConnection(true);
    let confirmed = await confirmLiveConnection(job);
    if (!confirmed) {
      setConnectionEpoch((previous) => previous + 1);
      await new Promise((resolve) => setTimeout(resolve, 1000));
      for (let i = 0; i < 20 && connectionRef.current !== "open"; i++) await new Promise((resolve) => setTimeout(resolve, 250));
      confirmed = await confirmLiveConnection(job);
    }
    setCheckingConnection(false);
    if (!confirmed) {
      setBusy(false); setStatus("failed"); lastStatus.current = "failed";
      setProblem("The live connection could not be confirmed. No order was submitted. Please try again.");
      return;
    }
    const startTime = Date.now();
    lastLiveReport.current = startTime;
    setStarted(startTime);
    void action("launch", job);
  }

  function resetForNewOrder() {
    if (!isTerminal(lastStatus.current)) return;
    current.current = null; lastStatus.current = "idle";
    setStatus("idle"); setStage(0); setCompleted([]); setInspections([]); setCertificate(undefined); setJournal([]); setElapsed(0); setDraftCount(0);
    setProblem("");
  }
  function resetTarget(next: { x: number; y: number }) { resetForNewOrder(); setTarget(next); }
  function chooseColor(next: string) { resetForNewOrder(); setColor(next.toUpperCase()); }
  function approveOrder() {
    if (needsApproval && !busy && current.current) void action("approve", current.current);
  }

  return <main className="shell" style={{ "--selected-color": color } as CSSProperties}>
    <header className="topbar">
      <a className="brand" href="#top"><span className="brand-icon"><i/><i/><i/><i/></span><span>PIXEL <b>FACTORY</b><small>Industrial division / Line 01</small></span></a>
      <div className="topright"><span className={`connection ${connected ? "online" : ""}`}><i/>{connected ? "INNGEST LIVE" : connectionStatus === "connecting" ? "CONNECTING" : "OFFLINE"}</span><a href="https://github.com/ManuelAnJimenez/inngest-pixel-factory" target="_blank" rel="noreferrer">Source code</a><a href="https://www.inngest.com/12-days-of-workflows" target="_blank" rel="noreferrer">The challenge</a></div>
    </header>

    <section className="hero" id="top">
      <div className="hero-copy"><h1>A very small order.</h1><p>Twelve machines, three inspectors and your signature stand between you and a single pixel.</p></div>
      <OutputMonitor certificate={certificate} target={target} setTarget={resetTarget} locked={active} color={color} />
    </section>

    <section className={`order-bar ${status}${needsApproval ? " needs-approval" : ""}`} aria-label="Your order">
      <ol className="steps">{["Choose", "Order", "Authorize", "Collect"].map((label, index) => <li key={label} className={index < step ? "done" : index === step && !["denied", "cancelled", "failed"].includes(status) ? "current" : ""} aria-current={index === step ? "step" : undefined}><i>{index + 1}</i>{label}</li>)}</ol>
      <p className="order-hint" role="status"><b>{checkingConnection ? "Checking live connection" : statusLabel[status]}{started > 0 && status !== "idle" ? ` · ${(elapsed / 1000).toFixed(0)}s` : ""}</b>{!connected ? "Waiting for the live Inngest connection." : hint}</p>
      <div className="order-actions">
        {!active && <button className="primary" disabled={!connected || busy} onClick={launch}>{status === "idle" ? "Manufacture one pixel" : "Start another pixel"}</button>}
        {status === "waiting" && <button className="primary approval" disabled={!needsApproval || busy} onClick={approveOrder}>{approvalSent ? "Approval sent" : "Authorize production"}</button>}
        {active && status !== "waiting" && !stalled && <button className="primary" disabled><span className="spinner"/>In production</button>}
        {canCancel && <button className="stop" disabled={cancelSent || busy} onClick={() => current.current && action("cancel", current.current)}>Emergency stop</button>}
        {stalled && <><button className="primary" onClick={() => { setConnectionEpoch((previous) => previous + 1); lastLiveReport.current = Date.now(); }}>Reconnect updates</button><button className="stop" onClick={() => { current.current = null; lastStatus.current = "failed"; setStatus("failed"); setProblem("Stopped watching the previous order. It may still be processing; you can start another pixel."); }}>Start over</button></>}
      </div>
      {problem && <div className="error" role="alert">{problem}</div>}
    </section>

    <div className="workspace">
      <aside className="panel controls">
        <div className="panel-heading"><h2>Order options</h2></div>
        <label className="field-label" htmlFor="color">Pigment</label>
        <div className="color-input"><input id="color" type="color" value={color} onChange={(event) => chooseColor(event.target.value)} disabled={active}/><span>{color}</span><span className="rgb-mark">RGB</span></div>
        <div className="palette" aria-label="Preset colors">{palette.map((entry) => <button key={entry} type="button" aria-label={`Choose ${entry}`} disabled={active} className={color === entry ? "selected" : ""} onClick={() => chooseColor(entry)} style={{ backgroundColor: entry }}/>)}</div>
        <span className="field-label" id="coordinate-label">Destination coordinate (0–31)</span>
        <div className="coordinate" role="group" aria-labelledby="coordinate-label">
          <CoordinateInput axis="X" value={mode === "invalid" ? CANVAS_SIZE : target.x} disabled={active || mode === "invalid"} onChange={(x) => resetTarget({ ...target, x })} />
          <CoordinateInput axis="Y" value={target.y} disabled={active} onChange={(y) => resetTarget({ ...target, y })} />
        </div>
        <label className="field-label">Production priority</label>
        <div className="choice" role="group" aria-label="Production priority"><button disabled={active} className={priority === "standard" ? "selected" : ""} onClick={() => setPriority("standard")}>Standard</button><button disabled={active} className={priority === "urgent" ? "selected" : ""} onClick={() => setPriority("urgent")}>Express</button></div>
        <label className="field-label">Test the factory</label>
        <div className="modes" role="group" aria-label="Demonstration mode">{([ ["normal", "Normal production", "Complete all twelve stations"], ["jammed", "Furnace jam", "Inject a temporary retryable fault"], ["invalid", "Invalid order", "Reject an out-of-bounds pixel"] ] as const).map(([value, title, description]) => <button key={value} disabled={active} className={`mode ${mode === value ? "selected" : ""}`} onClick={() => setMode(value)}><span className="radio"/><span><b>{title}</b><small>{description}</small></span></button>)}</div>
        <label className="check"><input type="checkbox" checked={burst} onChange={(event) => setBurst(event.target.checked)} disabled={active}/> Send 3 duplicate drafts (debounce)</label>
      </aside>
      <section className="panel factory-panel">
        <div className="panel-heading"><div><h2>Production line</h2></div><div className="factory-progress"><b>{completed.length}/12</b><span>STATIONS</span></div></div>
        <div className="progress"><span style={{ width: `${completed.length / 12 * 100}%` }}/></div>
        <FactoryScene stage={stage} completed={completed} color={mixedColor} status={status} jam={jam} approvalAction={needsApproval ? { disabled: busy, onApprove: approveOrder } : undefined}/>
        <div className={`live-banner ${status}`}><span className="live-marker"/><div><strong>{status === "idle" ? "Factory standing by" : STAGES.find((item) => item.id === stage)?.title ?? statusLabel[status]}</strong><p>{lastMessage ?? "Start the line and watch real Inngest events move your pixel from machine to machine."}</p></div></div>
      </section>
    </div>

    <section className="bottom-grid">
      <div className="panel log-panel"><div className="panel-heading"><div><h2>Production telemetry</h2></div><span className="counter">{journal.length} REPORTS</span></div><div className="journal" ref={journalBody} aria-live="polite">{journal.length ? journal.map((entry, index) => <div className="log-entry" key={`${index}-${entry.at}`}><time>{new Date(entry.at).toLocaleTimeString([], { hour12: false })}</time><i className={entry.status}/><span>{entry.message}</span></div>) : <div className="empty">Live execution reports will appear here.</div>}</div></div>
      <div className={`panel report-panel ${certificate ? "verified" : ""}`}><div className="panel-heading"><div><h2>Production report</h2></div><span className="qc-stamp">{certificate ? "PASSED" : "PENDING"}</span></div><div className="inspection-list">{STAMPS.map((stamp) => <div key={stamp}><i className={inspections.includes(stamp) ? "passed" : ""}>{inspections.includes(stamp) ? "✓" : "○"}</i>{stamp.replaceAll("-", " ")}</div>)}</div>{certificate ? <><div className="report-serial">{certificate.serial}</div><div className="report-metrics"><div><span>Draft events</span><b>{draftCount}</b></div><div><span>Mill attempts</span><b>{certificate.attempts}</b></div><div><span>A/B recipe</span><b>{certificate.recipe.variant}</b></div><div><span>Recipe score</span><b>{certificate.recipe.score}/100</b></div><div><span>RGB error</span><b>{certificate.recipe.delta}</b></div><div><span>Delivered</span><b>{certificate.pixels[0].color}</b></div></div><div className="completed-report">✓ One batch commit. One actual pixel. Twelve mechanisms.</div></> : <p className="empty">The three independent inspections and calibration scores appear after the workflow runs.</p>}</div>
    </section>
    <footer><span>PIXEL FACTORY / 12 Days of [weird] Workflows</span><span>Built with Inngest · Next.js · Canvas 2D</span></footer>
  </main>;
}

export default function Page() {
  const [sessionId, setSessionId] = useState<string>(); const [error, setError] = useState(false);
  useEffect(() => { fetch("/api/session", { cache: "no-store" }).then((response) => { if (!response.ok) throw new Error(); return response.json(); }).then((value) => setSessionId(value.sessionId)).catch(() => setError(true)); }, []);
  if (error) return <main className="loading"><h1>Factory unavailable</h1><button className="primary" onClick={() => location.reload()}>Reconnect</button></main>;
  if (!sessionId) return <main className="loading"><span className="spinner"/> Starting the factory…</main>;
  return <Factory sessionId={sessionId}/>;
}
