"use client";

import { useEffect, useRef, useState } from "react";
import { useRealtime } from "inngest/react";
import { bureauChannel } from "@/lib/channel";
import { STAGES, type BoopRequest, type Certificate, type Report } from "@/lib/protocol";

type Mode = BoopRequest["scenario"];
type Priority = BoopRequest["priority"];
type Status = Report["status"] | "idle";

const STATUS_LABEL: Record<Status, string> = {
  idle: "Awaiting application", working: "In processing", waiting: "Signature required",
  finished: "Permit authorized", denied: "Permit denied", cancelled: "Permit revoked", failed: "Processing failed",
};

function Duck({ approved }: { approved: boolean }) {
  return <div className={`duck-portrait ${approved ? "duck-approved" : ""}`} aria-hidden="true">
    <span className="portrait-grid" />
    <div className="duck-shadow" />
    <div className="duck-body"><div className="duck-wing" /></div>
    <div className="duck-head"><span className="duck-eye" /><span className="duck-cheek" /></div>
    <div className="duck-beak" /><div className="duck-cap"><span>★</span></div>
    <div className="portrait-label">SUBJECT 001 / RUBBER DUCK</div>
  </div>;
}

function playSqueak(certificate: Certificate) {
  const audio = new AudioContext();
  const now = audio.currentTime;
  const length = certificate.durationMs / 1000;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = "triangle";
  oscillator.frequency.setValueAtTime(certificate.pitch * 0.65, now);
  oscillator.frequency.exponentialRampToValueAtTime(certificate.pitch * 1.65, now + length * 0.28);
  oscillator.frequency.exponentialRampToValueAtTime(certificate.pitch * 0.58, now + length);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.19, now + 0.024);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(now);
  oscillator.stop(now + length);
  oscillator.onended = () => { void audio.close(); };
}

function Bureau({ sessionId }: { sessionId: string }) {
  const [mode, setMode] = useState<Mode>("normal");
  const [priority, setPriority] = useState<Priority>("standard");
  const [burst, setBurst] = useState(true);
  const [status, setStatus] = useState<Status>("idle");
  const [requestId, setRequestId] = useState("");
  const [stage, setStage] = useState(0);
  const [completed, setCompleted] = useState<number[]>([]);
  const [journal, setJournal] = useState<Report[]>([]);
  const [certificate, setCertificate] = useState<Certificate>();
  const [hasSqueaked, setHasSqueaked] = useState(false);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const current = useRef("");
  const lastReport = useRef("");
  const journalBody = useRef<HTMLDivElement>(null);

  const { connectionStatus, messages } = useRealtime({
    channel: bureauChannel({ sessionId }),
    topics: ["report"] as const,
    autoCloseOnTerminal: false,
    token: async () => {
      const res = await fetch("/api/token", { method: "POST" });
      if (!res.ok) throw new Error("Cannot connect to the bureau's live workflow service.");
      return res.json();
    },
  });
  const latest = messages.byTopic.report?.data;

  useEffect(() => {
    if (!latest || latest.requestId !== current.current) return;
    const key = `${latest.requestId}-${latest.stage}-${latest.status}-${latest.message}`;
    if (key === lastReport.current) return;
    lastReport.current = key;
    setStatus(latest.status);
    setStage(latest.stage);
    setCompleted((old) => [...new Set([...old, ...latest.completed])]);
    setJournal((old) => [...old, latest]);
    if (latest.certificate) setCertificate(latest.certificate);
    setBusy(false);
  }, [latest]);

  useEffect(() => {
    if (journalBody.current) journalBody.current.scrollTop = journalBody.current.scrollHeight;
  }, [journal]);

  const active = status === "working" || status === "waiting";
  const connected = connectionStatus === "open";
  const canCancel = active && (stage === 4 || stage === 5);

  async function action(action: "launch" | "approve" | "cancel", id = requestId) {
    setBusy(true);
    setProblem("");
    try {
      const result = await fetch("/api/permit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: id, priority, scenario: mode, action, burst }) });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error || "Request failed");
      if (action === "launch") {
        setStatus("working");
        setStage(8);
        setJournal([{
          requestId: id, stage: 8, status: "working", message: `${data.events} draft event${data.events === 1 ? "" : "s"} accepted by Inngest. Waiting for the debounce window.`,
          completed: [], at: new Date().toISOString(),
        }]);
      } else {
        setJournal((old) => [...old, { requestId: id, stage: action === "approve" ? 4 : 5, status: "working", message: action === "approve" ? "Signature event accepted by Inngest." : "Revocation event accepted by Inngest.", completed: [], at: new Date().toISOString() }]);
      }
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Unexpected error filing request.");
      if (action === "launch") setStatus("failed");
    } finally { setBusy(false); }
  }

  function launch() {
    const id = crypto.randomUUID();
    current.current = id;
    lastReport.current = "";
    setRequestId(id);
    setCompleted([]);
    setStage(8);
    setJournal([]);
    setCertificate(undefined);
    setHasSqueaked(false);
    setStatus("working");
    void action("launch", id);
  }

  function release() {
    if (!certificate || hasSqueaked) return;
    playSqueak(certificate);
    setHasSqueaked(true);
  }

  return <main className="shell">
    <header className="topbar">
      <div className="brand"><span className="emblem">B<span>.</span></span><div><strong>Bureau of the Boop</strong><small>DEPARTMENT OF ACOUSTIC AFFAIRS</small></div></div>
      <div className="topright"><span className={`connection ${connected ? "online" : ""}`}><i />{connected ? "INNGEST LIVE" : connectionStatus === "connecting" ? "CONNECTING" : "OFFLINE"}</span><a href="https://www.inngest.com/12-days-of-workflows" target="_blank" rel="noreferrer">About the challenge ↗</a></div>
    </header>
    <section className="hero">
      <div className="hero-copy"><div className="eyebrow">OFFICIAL PERMIT APPLICATION &nbsp; · &nbsp; FORM BP-001</div><h1>One tiny squeak.<br /><em>Twelve departments.</em></h1><p>Our rubber officer needs a permit to squeak. Test the entire ridiculous process, powered by twelve real Inngest workflow mechanisms.</p><div className="hero-info"><span><b>{completed.length.toString().padStart(2, "0")}</b> / 12 mechanisms completed</span><span className="separator" /><span><b>{certificate ? "01" : "00"}</b> authorized squeaks</span></div></div>
      <Duck approved={status === "finished"} />
    </section>
    <div className="workspace">
      <section className="card application">
        <div className="card-heading"><div><span className="eyebrow">APPLICATION</span><h2>Request a boop</h2></div><span className="paper-id">BP–001</span></div>
        <label>Filing priority</label>
        <div className="choice" role="group" aria-label="Filing priority"><button disabled={active} className={priority === "standard" ? "selected" : ""} onClick={() => setPriority("standard")}>Ordinary</button><button disabled={active} className={priority === "urgent" ? "selected" : ""} onClick={() => setPriority("urgent")}>Emergency</button></div>
        <label>Demonstration mode</label>
        <div className="modes" role="group" aria-label="Demonstration mode">
          {([ ["normal", "Normal permit", "All 12 mechanisms"], ["jammed", "Calibration jam", "Recover from a temporary error"], ["double", "Illegal double squeak", "Demonstrate fail-fast rejection"] ] as const).map(([value, title, desc]) => <button key={value} className={`mode ${mode === value ? "selected" : ""}`} disabled={active} onClick={() => setMode(value)}><span className="radio" /><span><b>{title}</b><small>{desc}</small></span></button>)}
        </div>
        <label className="check"><input type="checkbox" checked={burst} onChange={(e) => setBurst(e.target.checked)} disabled={active} /> Simulate three impatient submissions</label>
        <div className="processing"><span className={`status-dot ${status}`} />{STATUS_LABEL[status]}{busy && <span className="spinner" />}</div>
        {!active && <button className="primary" onClick={launch} disabled={!connected || busy}>{status === "idle" ? "File my application" : "File another permit"}<span>↗</span></button>}
        {status === "waiting" && <button className="primary" disabled={busy} onClick={() => action("approve")}>Sign the permit <span>✍</span></button>}
        {canCancel && <button className="cancel" disabled={busy} onClick={() => action("cancel")}>Revoke application</button>}
        {active && status !== "waiting" && !canCancel && <div className="wait-note">The departments are processing your request.</div>}
        {problem && <div className="error" role="alert">{problem}</div>}
        {!connected && <div className="connection-note">Live workflow connection is required. Reconnect or reload if it remains offline.</div>}
      </section>
      <section className="card flow">
        <div className="card-heading"><div><span className="eyebrow">LIVE INNGEST EXECUTION</span><h2>The approval chain</h2></div><time>{completed.length}/12</time></div>
        <div className="progress-track"><span style={{ width: `${completed.length / 12 * 100}%` }} /></div>
        <div className="stage-grid">{STAGES.map((item) => <div key={item.id} className={`stage ${completed.includes(item.id) ? "done" : stage === item.id && active ? "current" : "pending"}`} title={item.detail}><div className="stage-top"><span className="stage-num">{String(item.id).padStart(2, "0")}</span><span className="stage-state">{completed.includes(item.id) ? "✓" : stage === item.id && active ? "●" : "○"}</span></div><strong>{item.title}</strong><small>{item.feature}</small></div>)}</div>
      </section>
    </div>
    <div className="bottom-grid">
      <section className="card journal"><div className="card-heading"><div><span className="eyebrow">RECEIVED FROM INNGEST</span><h2>Department log</h2></div><span className="counter">{journal.length} MESSAGES</span></div><div className="journal-body" ref={journalBody} aria-live="polite">{journal.length === 0 ? <p className="empty">Your application history will appear here when the workflow starts.</p> : journal.map((item, i) => <div className="journal-row" key={`${i}-${item.at}`}><time>{new Date(item.at).toLocaleTimeString([], { hour12: false })}</time><span className={`log-marker ${item.status}`} /><span>{item.message}</span></div>)}</div></section>
      <section className={`card certificate ${certificate ? "cert-issued" : ""}`}><div className="card-heading"><div><span className="eyebrow">FINAL DOCUMENT</span><h2>Acoustic permit</h2></div><div className="certificate-seal">BOOP<br />★</div></div>{certificate ? <><div className="cert-serial">{certificate.serial}</div><div className="cert-data"><span>Recipe <b>{certificate.variant}</b></span><span>Score <b>{certificate.score}/100</b></span><span>Length <b>{certificate.durationMs}ms</b></span><span>Pitch <b>{certificate.pitch}Hz</b></span></div><p>Verified by {certificate.stamps.length} distinct inspectors. One squeak approved.</p><button className="primary" onClick={release} disabled={hasSqueaked}>{hasSqueaked ? "Squeak released ✓" : "Release your squeak"}<span>♪</span></button></> : <div className="cert-blank"><span>▧</span><p>No permit issued. Await all twelve approvals.</p></div>}</section>
    </div>
    <footer><span>2026 • The Bureau of the Boop • Fictional department, real workflow.</span><span>Built with Inngest · 12 Days of [weird] Workflows</span></footer>
  </main>;
}

export default function Page() {
  const [sessionId, setSessionId] = useState<string>();
  const [error, setError] = useState(false);
  useEffect(() => {
    fetch("/api/session", { cache: "no-store" }).then((res) => { if (!res.ok) throw new Error(); return res.json(); }).then((value) => setSessionId(value.sessionId)).catch(() => setError(true));
  }, []);
  if (error) return <main className="loading"><h1>Registry unavailable.</h1><button className="primary" onClick={() => location.reload()}>Retry</button></main>;
  if (!sessionId) return <main className="loading"><span className="spinner" /> Opening the Bureau of the Boop…</main>;
  return <Bureau sessionId={sessionId} />;
}
