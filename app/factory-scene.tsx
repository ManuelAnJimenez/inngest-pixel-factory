"use client";

import { useEffect, useRef, useState } from "react";
import { FLOW_ORDER, STAGES, type Report } from "@/lib/protocol";

type Point = [number, number];
type View = { stage: number; completed: number[]; color: string; status: Report["status"] | "idle"; jam: boolean };
type SceneProps = View & { approvalAction?: { disabled: boolean; onApprove: () => void } };
const W = 1160;
const H = 634;
const route = FLOW_ORDER.map((id, index) => {
  const row = Math.floor(index / 4), offset = index % 4;
  const col = row % 2 === 0 ? offset : 3 - offset;
  return { id, x: 151 + col * 286, y: 124 + row * 188 };
});

const metal = ["#77938f", "#3c5759", "#253e44"] as const;
const yellow = ["#e8bc64", "#b07a32", "#735129"] as const;
const teal = ["#75c9b9", "#397e77", "#26565b"] as const;
const blue = ["#8dabbf", "#466a80", "#2d465b"] as const;
type Palette = readonly [string, string, string];

function polygon(ctx: CanvasRenderingContext2D, points: Point[], fill: string, stroke?: string) {
  ctx.beginPath(); ctx.moveTo(...points[0]);
  points.slice(1).forEach((point) => ctx.lineTo(...point)); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.2; ctx.stroke(); }
}

function line(ctx: CanvasRenderingContext2D, points: Point[], color: string, width = 2) {
  ctx.beginPath(); ctx.moveTo(...points[0]); points.slice(1).forEach((point) => ctx.lineTo(...point));
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.stroke();
}

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, stroke?: string) {
  ctx.fillStyle = color; ctx.fillRect(x, y, w, h);
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.strokeRect(x, y, w, h); }
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, depth: number, height: number, colors: Palette) {
  const left: Point = [x - width / 2, y], right: Point = [x + width / 2, y], front: Point = [x, y + depth / 2], back: Point = [x, y - depth / 2];
  const high = (point: Point): Point => [point[0], point[1] - height];
  polygon(ctx, [left, front, high(front), high(left)], colors[1], "#1c2d33");
  polygon(ctx, [front, right, high(right), high(front)], colors[2], "#1c2d33");
  polygon(ctx, [high(back), high(right), high(front), high(left)], colors[0], "#1c2d33");
}

function cylinder(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, height: number, colors: Palette) {
  ellipse(ctx, x, y, radius, radius * .35, colors[2]);
  rect(ctx, x - radius, y - height, radius * 2, height, colors[1]);
  rect(ctx, x - radius + 4, y - height, 5, height, colors[0]);
  ellipse(ctx, x, y - height, radius, radius * .35, colors[0]);
  ellipse(ctx, x, y - height, radius * .55, radius * .19, colors[2]);
}

function light(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, active: boolean) {
  ctx.save(); if (active) { ctx.shadowColor = color; ctx.shadowBlur = 14; }
  ellipse(ctx, x, y, 4, 4, color); ctx.restore();
}

function screen(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, text: string) {
  rect(ctx, x, y, w, h, "#10232b", "#739496");
  ctx.fillStyle = color; ctx.font = "bold 10px monospace"; ctx.textAlign = "center";
  ctx.fillText(text, x + w / 2, y + h / 2 + 3);
}

function fan(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, tick: number, moving: boolean) {
  ellipse(ctx, x, y, radius + 3, radius + 3, "#172e38");
  ellipse(ctx, x, y, radius, radius, "#557787");
  ctx.save(); ctx.translate(x, y); ctx.rotate(moving ? tick * .006 : .4);
  for (let i = 0; i < 5; i++) {
    ctx.rotate(Math.PI * 2 / 5);
    polygon(ctx, [[1, 0], [radius - 2, -3], [radius / 2, 5]], "#a2bcc2");
  }
  ctx.restore(); ellipse(ctx, x, y, 4, 4, "#152b34");
}

function machine(ctx: CanvasRenderingContext2D, id: number, x: number, y: number, active: boolean, color: string, tick: number, jam: boolean) {
  const indicator = active ? "#FFD26B" : "#54716e";
  const oscillation = active ? Math.sin(tick * .006) * 5 : 0;
  ellipse(ctx, x + 6, y + 7, 73, 29, "#05191e66");
  box(ctx, x, y + 6, 160, 78, 7, ["#48626b", "#30454e", "#1d363f"]);
  for (const side of [-1, 1]) { ellipse(ctx, x + side * 65, y + 2, 3, 2, "#a9aca0"); }
  switch (id) {
    case 8: // Intake portal and optical scanner.
      box(ctx, x, y, 100, 45, 8, metal);
      box(ctx, x - 40, y - 4, 28, 27, 58, teal);
      box(ctx, x + 40, y - 4, 28, 27, 58, teal);
      box(ctx, x, y - 52, 106, 26, 11, teal);
      rect(ctx, x - 43, y - 58, 86, 10, "#193b42");
      for (let i = 0; i < 6; i++) rect(ctx, x - 34 + i * 13, y - 55, 7, 3, indicator);
      line(ctx, [[x - 30, y - 25 + oscillation], [x + 30, y - 25 + oscillation]], active ? color : "#466a64", 3);
      box(ctx, x, y + 9, 19, 12, 10, [color, "#74653a", "#433b2a"]);
      break;
    case 10: // Priority rail with a little powered trolley.
      for (const offset of [-19, 19]) {
        line(ctx, [[x - 65, y + offset], [x + 65, y + offset]], "#849797", 5);
        for (let i = -54; i <= 54; i += 18) line(ctx, [[x + i, y + offset - 7], [x + i, y + offset + 7]], "#263b45", 3);
      }
      box(ctx, x + oscillation * 3, y + 5, 71, 40, 19, yellow);
      box(ctx, x + oscillation * 3 - 13, y - 6, 35, 24, 36, metal);
      rect(ctx, x + oscillation * 3 - 24, y - 36, 17, 11, "#8bc9c1");
      light(ctx, x + 29 + oscillation * 3, y - 9, indicator, active);
      break;
    case 6: // Three-way conveyor routing.
      for (const offset of [-44, 0, 44]) {
        box(ctx, x + offset, y + 4, 36, 46, 16, metal);
        for (let i = 0; i < 3; i++) line(ctx, [[x + offset - 16, y - 17 + i * 9], [x + offset + 16, y - 17 + i * 9]], "#91aaa6", 3);
      }
      box(ctx, x, y - 11, 31, 23, 49, teal);
      screen(ctx, x - 17, y - 52, 35, 16, indicator, "1/1");
      line(ctx, [[x - 53, y - 32], [x - 29, y - 44], [x + 54, y - 44]], "#dab475", 4);
      break;
    case 1: // Hydraulic order press.
      box(ctx, x, y + 3, 83, 49, 13, metal);
      box(ctx, x - 34, y - 7, 19, 19, 65, yellow);
      box(ctx, x + 34, y - 7, 19, 19, 65, yellow);
      box(ctx, x, y - 63, 101, 32, 10, yellow);
      rect(ctx, x - 7, y - 56, 14, 40 + oscillation, "#bdd0c6");
      box(ctx, x, y - 15 + oscillation, 45, 27, 9, metal);
      polygon(ctx, [[x - 23, y - 8], [x + 3, y - 20], [x + 23, y - 9], [x, y + 4]], "#dbe5d0");
      line(ctx, [[x - 3, y - 12], [x + 10, y - 7]], "#53656a", 2);
      break;
    case 2: // Safety checkpoint.
      box(ctx, x - 43, y + 1, 25, 25, 43, metal);
      box(ctx, x + 43, y + 1, 25, 25, 43, metal);
      box(ctx, x, y - 36, 90, 23, 12, yellow);
      rect(ctx, x - 36, y - 40, 72, 12, active ? "#ba6039" : "#e0b354");
      for (let i = 0; i < 6; i++) polygon(ctx, [[x - 36 + i * 12, y - 28], [x - 29 + i * 12, y - 28], [x - 21 + i * 12, y - 40], [x - 28 + i * 12, y - 40]], "#283942");
      light(ctx, x - 44, y - 44, indicator, active); light(ctx, x + 44, y - 44, indicator, active);
      break;
    case 7: // Furnace and smokestacks.
      box(ctx, x, y + 3, 105, 65, 57, ["#746d66", "#4b484b", "#37383e"]);
      cylinder(ctx, x + 34, y - 52, 12, 30, metal);
      cylinder(ctx, x - 22, y - 51, 10, 19, metal);
      rect(ctx, x - 32, y - 39, 64, 32, "#17282d", "#a0804b");
      for (let i = 0; i < 5; i++) {
        const flame = active ? 13 + Math.sin(tick * .011 + i) * 8 : 5;
        polygon(ctx, [[x - 26 + i * 12, y - 10], [x - 20 + i * 12, y - 10 - flame], [x - 14 + i * 12, y - 10]], active ? "#ffb94b" : "#704e32");
      }
      if (active) for (let i = 0; i < 4; i++) ellipse(ctx, x + 34 + Math.sin(tick * .002 + i) * 5, y - 83 - (tick * .012 + i * 8) % 25, 5 + i, 3 + i, "#b2c9bb36");
      break;
    case 3: // Two pigment mixing tanks and pipes.
      cylinder(ctx, x - 37, y + 3, 24, 47, teal);
      cylinder(ctx, x + 37, y + 3, 24, 47, blue);
      line(ctx, [[x - 37, y - 45], [x - 37, y - 61], [x + 37, y - 61], [x + 37, y - 45]], "#d1b77f", 8);
      line(ctx, [[x - 37, y - 45], [x - 37, y - 61], [x + 37, y - 61], [x + 37, y - 45]], "#8f8765", 3);
      rect(ctx, x - 43, y - 29, 12, 18, active ? color : "#a8c5ad", "#203c41");
      rect(ctx, x + 31, y - 29, 12, 18, active ? color : "#a8c5ad", "#203c41");
      box(ctx, x, y + 5, 29, 19, 17, yellow); light(ctx, x, y - 17, jam ? "#ff745f" : indicator, active);
      break;
    case 4: // Operator's glass control booth.
      box(ctx, x, y + 6, 105, 62, 55, blue);
      rect(ctx, x - 40, y - 49, 80, 25, "#15383f", "#90aeb1");
      rect(ctx, x - 33, y - 45, 66, 17, "#649b92");
      line(ctx, [[x - 11, y - 47], [x - 11, y - 26]], "#25434c", 3);
      line(ctx, [[x + 11, y - 47], [x + 11, y - 26]], "#25434c", 3);
      screen(ctx, x - 19, y - 19, 38, 17, indicator, active ? "HOLD" : "CTRL");
      light(ctx, x + 44, y - 55, indicator, active);
      break;
    case 5: // Cooling section with animated fans.
      box(ctx, x, y + 4, 111, 64, 52, blue);
      fan(ctx, x - 26, y - 29, 19, tick, active);
      fan(ctx, x + 26, y - 29, 19, tick, active);
      for (let i = 0; i < 5; i++) line(ctx, [[x - 24 + i * 12, y - 5], [x - 24 + i * 12, y + 1]], "#19343c", 3);
      break;
    case 12: // A/B color laboratory.
      box(ctx, x, y + 4, 110, 55, 19, metal);
      cylinder(ctx, x - 32, y - 7, 15, 40, ["#adbdca", "#5e8790", "#364f58"]);
      cylinder(ctx, x + 32, y - 7, 15, 40, ["#adbdca", "#5e8790", "#364f58"]);
      rect(ctx, x - 41, y - 29, 18, 15, color); rect(ctx, x + 23, y - 29, 18, 15, "#72b7ba");
      line(ctx, [[x - 32, y - 45], [x - 32, y - 55], [x + 32, y - 55], [x + 32, y - 45]], "#c8b075", 4);
      screen(ctx, x - 21, y + 1, 42, 16, indicator, "A / B");
      break;
    case 9: // Three independent inspection arms.
      for (const [i, offset] of [-42, 0, 42].entries()) {
        box(ctx, x + offset, y + 7, 35, 29, 13, teal);
        line(ctx, [[x + offset, y - 5], [x + offset - 8, y - 28], [x + offset + 8, y - 44 + oscillation]], "#c8b577", 7);
        ellipse(ctx, x + offset + 8, y - 44 + oscillation, 7, 7, "#4f726d");
        light(ctx, x + offset + 8, y - 44 + oscillation, i === 1 ? color : indicator, active);
      }
      box(ctx, x, y + 15, 26, 14, 11, [color, "#74653a", "#433b2a"]);
      break;
    case 11: // Oversized gantry crane and final display.
      box(ctx, x - 50, y + 3, 24, 28, 76, yellow);
      box(ctx, x + 50, y + 3, 24, 28, 76, yellow);
      box(ctx, x, y - 65, 120, 23, 11, yellow);
      line(ctx, [[x - 43, y - 74], [x + 43, y - 74]], "#d3d0a6", 3);
      box(ctx, x + oscillation * 2, y - 60, 31, 18, 9, metal);
      line(ctx, [[x + oscillation * 2, y - 61], [x + oscillation * 2, y - 22 + oscillation]], "#d1ddd0", 3);
      box(ctx, x + oscillation * 2, y - 19 + oscillation, 18, 13, 12, [color, "#886e42", "#4b3d2c"]);
      box(ctx, x, y + 11, 48, 25, 8, metal);
      break;
  }
  light(ctx, x + 68, y + 5, indicator, active);
}

function paint(ctx: CanvasRenderingContext2D, view: View, tick: number, cargo: number, celebrating: boolean) {
  ctx.clearRect(0, 0, W, H);
  rect(ctx, 0, 0, W, H, "#0f232b");
  ctx.save(); ctx.globalAlpha = .55;
  for (let y = 0; y < H; y += 32) line(ctx, [[0, y], [W, y]], "#253f45", 1);
  for (let x = 0; x < W; x += 32) line(ctx, [[x, 0], [x, H]], "#253f45", 1);
  ctx.restore();
  rect(ctx, 16, 14, W - 32, H - 28, "#172d36", "#537176");
  for (let row = 0; row < 3; row++) {
    const y = 43 + row * 188;
    rect(ctx, 33, y, W - 66, 142, "#203841", "#3d5960");
    for (let x = 46; x < W - 46; x += 53) line(ctx, [[x, y + 141], [x + 25, y + 116]], "#284650", 1);
  }
  // The continuous conveyor follows the actual execution order.
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i], b = route[i + 1];
    const past = i < cargo;
    line(ctx, [[a.x, a.y + 16], [b.x, b.y + 16]], "#0b1b23", 27);
    line(ctx, [[a.x, a.y + 16], [b.x, b.y + 16]], past ? "#547a75" : "#3c555d", 19);
    const distance = Math.hypot(a.x - b.x, a.y - b.y), segments = Math.floor(distance / 10);
    for (let j = 1; j < segments; j++) {
      const fraction = (j + (past ? tick * .002 % 1 : 0)) / segments;
      const xx = a.x + (b.x - a.x) * fraction, yy = a.y + 16 + (b.y - a.y) * fraction;
      const horizontal = a.y === b.y;
      line(ctx, horizontal ? [[xx, yy - 7], [xx, yy + 7]] : [[xx - 7, yy], [xx + 7, yy]], "#a7b1a65c", 2);
    }
  }
  for (const item of route) {
    const stage = STAGES.find((entry) => entry.id === item.id)!;
    const done = view.completed.includes(item.id), active = view.stage === item.id && (view.status === "working" || view.status === "waiting");
    const failed = view.stage === item.id && (view.status === "denied" || view.status === "cancelled" || view.status === "failed");
    const tint = failed ? "#fa7d6b" : active ? "#ffcf70" : done ? "#77d9ae" : "#80969c";
    if (active) {
      ctx.save(); ctx.globalAlpha = .18 + .07 * Math.sin(tick * .007);
      ellipse(ctx, item.x, item.y - 4, 111, 54, view.jam ? "#f77a59" : "#fbd36a"); ctx.restore();
    }
    machine(ctx, item.id, item.x, item.y, active || (celebrating && item.id === 11), view.color, tick, view.jam && item.id === 3);
    rect(ctx, item.x - 107, item.y + 44, 214, 43, "#132831", active ? tint : "#38535a");
    rect(ctx, item.x - 107, item.y + 44, 3, 43, tint);
    ctx.font = "bold 11px monospace"; ctx.fillStyle = tint; ctx.textAlign = "left";
    ctx.fillText(String(item.id).padStart(2, "0"), item.x - 96, item.y + 60);
    ctx.font = "bold 15px Arial, sans-serif"; ctx.fillStyle = "#e6eeea";
    ctx.fillText(stage.title, item.x - 69, item.y + 61);
    ctx.font = "11px monospace"; ctx.fillStyle = "#95aaa9"; ctx.fillText(stage.feature, item.x - 96, item.y + 77);
    ctx.font = "bold 15px Arial"; ctx.fillStyle = tint; ctx.textAlign = "right";
    ctx.fillText(failed ? "×" : done ? "✓" : active ? "●" : "○", item.x + 96, item.y + 77);
  }
  if (view.status === "working" || view.status === "waiting" || view.status === "finished") {
    const index = Math.floor(cargo), a = route[index], b = route[Math.min(route.length - 1, index + 1)], fraction = cargo - index;
    const x = a.x + (b.x - a.x) * fraction, y = a.y + (b.y - a.y) * fraction + 18;
    ctx.save(); ctx.shadowColor = view.color; ctx.shadowBlur = 15;
    box(ctx, x, y, 19, 13, 12, [view.color, "#c19877", "#78604b"]); ctx.restore();
    rect(ctx, x - 3, y - 15, 6, 4, "#f7f5dd");
  }
  ctx.fillStyle = "#a8b7b8"; ctx.font = "11px monospace"; ctx.textAlign = "left";
  ctx.fillText("INTAKE → 12 STATIONS → ONE PIXEL", 37, 30);
  ctx.textAlign = "right"; ctx.fillStyle = "#75d9b1"; ctx.fillText("LIVE / EVENT-DRIVEN", W - 37, 30);
}

export function FactoryScene(view: SceneProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const current = useRef(view);
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => { current.current = view; }, [view]);
  useEffect(() => {
    const scroller = scrollRef.current;
    const station = route.find((item) => item.id === view.stage);
    if (!scroller || !station || selected !== null || scroller.scrollWidth <= scroller.clientWidth) return;
    const left = station.x / W * scroller.scrollWidth - scroller.clientWidth / 2;
    scroller.scrollTo({ left, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [view.stage, selected]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let frame = 0, cargo = 0, lastTick = 0, finishedAt = 0;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const render = (tick: number) => {
      const state = current.current;
      const destination = Math.max(0, FLOW_ORDER.indexOf(state.stage as typeof FLOW_ORDER[number]));
      if (state.status === "finished") finishedAt ||= tick;
      else finishedAt = 0;
      if (!state.stage || state.status === "idle") cargo = 0;
      else if (reduceMotion.matches || destination < cargo) cargo = destination;
      else cargo = Math.min(destination, cargo + Math.min(40, tick - lastTick) / 360);
      lastTick = tick;
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      paint(ctx, state, reduceMotion.matches ? 0 : tick, cargo, !reduceMotion.matches && finishedAt > 0 && tick - finishedAt < 2200);
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, []);

  const detail = STAGES.find((item) => item.id === (selected ?? view.stage));
  return <div>
    <div className="factory-map" ref={scrollRef}><div className="factory-map-inner">
      <canvas ref={ref} width={W * 2} height={H * 2} aria-label="Animated twelve-station factory, tracking actual workflow reports" />
      {route.map((item) => <button key={item.id} type="button" className={`station-hit${item.id === 4 && view.approvalAction ? " awaiting-approval" : ""}`} style={{ left: `${(item.x - 110) / W * 100}%`, top: `${(item.y - 86) / H * 100}%`, width: `${220 / W * 100}%`, height: `${175 / H * 100}%` }} title={STAGES.find((stage) => stage.id === item.id)?.detail} aria-label={`Inspect ${STAGES.find((stage) => stage.id === item.id)?.title}`} onClick={() => setSelected(item.id)} />)}
      {view.approvalAction && route.filter((item) => item.id === 4).map((item) =>
        <button key={item.id} type="button" className="station-approval" style={{ left: `${item.x / W * 100}%`, top: `${(item.y - 72) / H * 100}%` }} aria-label="Authorize here at the control booth" disabled={view.approvalAction?.disabled} onClick={view.approvalAction?.onApprove}>
          <span aria-hidden="true">!</span> Authorize here
        </button>)}
    </div></div>
    <p className="map-swipe">Swipe the factory floor to explore all twelve stations.</p>
    <div className="station-detail" aria-live="polite"><span className="station-detail-id">{detail ? String(detail.id).padStart(2, "0") : "—"}</span><div><strong>{detail ? detail.title : "Explore a station"}</strong><span>{detail ? detail.detail : "Select any machine to see its workflow primitive."}</span></div>{selected !== null && <button onClick={() => setSelected(null)}>Follow live</button>}</div>
  </div>;
}
