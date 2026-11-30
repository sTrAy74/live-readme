#!/usr/bin/env npx tsx
/**
 * Compile a choreo.json storyboard into a GitHub-safe animated SVG.
 *
 * Usage:
 *   npx tsx skills/choreo/scripts/compile.ts <choreo.json> [-o out.svg]
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

// ── Types ──────────────────────────────────────────────────────────────────

export type AnsiColor =
  | "black"
  | "red"
  | "green"
  | "yellow"
  | "blue"
  | "magenta"
  | "cyan"
  | "white"
  | "bright-black"
  | "bright-red"
  | "bright-green"
  | "bright-yellow"
  | "bright-blue"
  | "bright-magenta"
  | "bright-cyan"
  | "bright-white";

export interface Token {
  text: string;
  color?: AnsiColor | string;
  bold?: boolean;
  dim?: boolean;
}

export interface CapturedLine {
  tokens: Token[];
}

export interface Panel {
  id: string;
  step?: string;
  title: string;
  prompt?: string;
  command: string;
  lines: CapturedLine[];
  /** Draw an animated beam from this panel id into the current one */
  connectFrom?: string;
}

export type Layout = "single" | "split-horizontal" | "split-vertical" | "bento-3";

export interface ChoreoSpec {
  layout: Layout;
  loopSeconds: number;
  holdSeconds?: number;
  width?: number;
  height?: number;
  panels: Panel[];
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PanelGeo {
  panel: Panel;
  rect: Rect;
  contentX: number;
  contentY: number;
  contentW: number;
  lineH: number;
}

// ── Geometry ───────────────────────────────────────────────────────────────

const PAD = 16;
const GAP = 14;
const CHROME_H = 36;
const RADIUS = 12;

function layoutPanels(spec: ChoreoSpec): { width: number; height: number; geos: PanelGeo[] } {
  const width = spec.width ?? 890;
  const panels = spec.panels;
  if (panels.length === 0) throw new Error("choreo.json needs at least one panel");

  let height = spec.height ?? 0;
  const geos: PanelGeo[] = [];

  const makeGeo = (panel: Panel, rect: Rect): PanelGeo => ({
    panel,
    rect,
    contentX: rect.x + 16,
    contentY: rect.y + CHROME_H + 14,
    contentW: rect.w - 32,
    lineH: 18,
  });

  if (spec.layout === "single" || panels.length === 1) {
    height = height || 320;
    geos.push(makeGeo(panels[0]!, { x: PAD, y: PAD, w: width - PAD * 2, h: height - PAD * 2 }));
  } else if (spec.layout === "split-horizontal") {
    height = height || 340;
    const innerW = width - PAD * 2 - GAP;
    const pw = Math.floor(innerW / 2);
    geos.push(makeGeo(panels[0]!, { x: PAD, y: PAD, w: pw, h: height - PAD * 2 }));
    geos.push(
      makeGeo(panels[1]!, {
        x: PAD + pw + GAP,
        y: PAD,
        w: width - PAD - (PAD + pw + GAP),
        h: height - PAD * 2,
      }),
    );
  } else if (spec.layout === "split-vertical") {
    height = height || 520;
    const innerH = height - PAD * 2 - GAP;
    const ph = Math.floor(innerH / 2);
    geos.push(makeGeo(panels[0]!, { x: PAD, y: PAD, w: width - PAD * 2, h: ph }));
    geos.push(
      makeGeo(panels[1]!, {
        x: PAD,
        y: PAD + ph + GAP,
        w: width - PAD * 2,
        h: height - PAD - (PAD + ph + GAP),
      }),
    );
  } else {
    // bento-3: left tall + two stacked right
    height = height || 420;
    const leftW = Math.floor((width - PAD * 2 - GAP) * 0.48);
    const rightX = PAD + leftW + GAP;
    const rightW = width - PAD - rightX;
    const rightH = Math.floor((height - PAD * 2 - GAP) / 2);
    geos.push(makeGeo(panels[0]!, { x: PAD, y: PAD, w: leftW, h: height - PAD * 2 }));
    if (panels[1]) {
      geos.push(makeGeo(panels[1], { x: rightX, y: PAD, w: rightW, h: rightH }));
    }
    if (panels[2]) {
      geos.push(
        makeGeo(panels[2], {
          x: rightX,
          y: PAD + rightH + GAP,
          w: rightW,
          h: height - PAD - (PAD + rightH + GAP),
        }),
      );
    }
  }

  return { width, height, geos };
}

// ── Timeline ───────────────────────────────────────────────────────────────

interface Beat {
  panelIndex: number;
  kind: "type" | "stream" | "beam" | "hold" | "reset";
  start: number; // 0..1 fraction of loop
  end: number;
  /** For stream: which line index becomes visible during this beat */
  lineIndex?: number;
}

function buildTimeline(spec: ChoreoSpec): Beat[] {
  const panels = spec.panels;
  const holdSeconds = spec.holdSeconds ?? Math.min(3, spec.loopSeconds * 0.25);
  const resetSeconds = 0.4;
  const activeSeconds = Math.max(0.5, spec.loopSeconds - holdSeconds - resetSeconds);

  // Weight each panel by command length + line count
  const weights = panels.map((p) => {
    const typeW = Math.max(8, p.command.length);
    const streamW = Math.max(1, p.lines.length) * 6;
    const beamW = p.connectFrom ? 4 : 0;
    return typeW + streamW + beamW;
  });
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;

  const beats: Beat[] = [];
  let cursor = 0; // fraction 0..activeSeconds/loopSeconds of active portion

  const activeFrac = activeSeconds / spec.loopSeconds;
  const holdFrac = holdSeconds / spec.loopSeconds;
  const resetFrac = resetSeconds / spec.loopSeconds;

  for (let i = 0; i < panels.length; i++) {
    const p = panels[i]!;
    const share = (weights[i]! / totalW) * activeFrac;

    const typeW = Math.max(8, p.command.length);
    const streamW = Math.max(1, p.lines.length) * 6;
    const beamW = p.connectFrom ? 4 : 0;
    const local = typeW + streamW + beamW;

    const typeDur = (typeW / local) * share;
    const streamDur = (streamW / local) * share;
    const beamDur = (beamW / local) * share;

    beats.push({ panelIndex: i, kind: "type", start: cursor, end: cursor + typeDur });
    cursor += typeDur;

    const lineCount = Math.max(1, p.lines.length);
    const perLine = streamDur / lineCount;
    for (let li = 0; li < p.lines.length; li++) {
      beats.push({
        panelIndex: i,
        kind: "stream",
        start: cursor + li * perLine,
        end: cursor + (li + 1) * perLine,
        lineIndex: li,
      });
    }
    cursor += streamDur;

    if (p.connectFrom && beamDur > 0) {
      beats.push({ panelIndex: i, kind: "beam", start: cursor, end: cursor + beamDur });
      cursor += beamDur;
    }
  }

  // Snap cursor to activeFrac (float drift)
  cursor = activeFrac;
  beats.push({
    panelIndex: -1,
    kind: "hold",
    start: cursor,
    end: cursor + holdFrac,
  });
  cursor += holdFrac;
  beats.push({
    panelIndex: -1,
    kind: "reset",
    start: cursor,
    end: Math.min(1, cursor + resetFrac),
  });

  return beats;
}

function pct(n: number): string {
  return `${(Math.max(0, Math.min(1, n)) * 100).toFixed(3)}%`;
}

// ── SVG helpers ────────────────────────────────────────────────────────────

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function colorVar(color?: string): string {
  if (!color) return "var(--fg)";
  const known = new Set([
    "black",
    "red",
    "green",
    "yellow",
    "blue",
    "magenta",
    "cyan",
    "white",
    "bright-black",
    "bright-red",
    "bright-green",
    "bright-yellow",
    "bright-blue",
    "bright-magenta",
    "bright-cyan",
    "bright-white",
  ]);
  if (known.has(color)) return `var(--ansi-${color})`;
  // allow raw hex
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color)) return color;
  return "var(--fg)";
}

function themeCss(): string {
  return `
    :root, svg {
      --bg-canvas: #f4f5f7;
      --bg-panel: #ffffff;
      --bg-chrome: #eef0f3;
      --border: #d0d7de;
      --fg: #1f2328;
      --fg-muted: #656d76;
      --prompt: #0550ae;
      --cursor: #1f2328;
      --beam: #0969da;
      --step-bg: #ddf4ff;
      --step-fg: #0550ae;
      --ansi-black: #24292f;
      --ansi-red: #cf222e;
      --ansi-green: #116329;
      --ansi-yellow: #4d2d00;
      --ansi-blue: #0550ae;
      --ansi-magenta: #8250df;
      --ansi-cyan: #1b7c83;
      --ansi-white: #6e7781;
      --ansi-bright-black: #656d76;
      --ansi-bright-red: #a40e26;
      --ansi-bright-green: #1a7f37;
      --ansi-bright-yellow: #9a6700;
      --ansi-bright-blue: #0969da;
      --ansi-bright-magenta: #8250df;
      --ansi-bright-cyan: #3192aa;
      --ansi-bright-white: #1f2328;
      --dot-r: #ff5f57;
      --dot-y: #febc2e;
      --dot-g: #28c840;
    }
    @media (prefers-color-scheme: dark) {
      :root, svg {
        --bg-canvas: #0d1117;
        --bg-panel: #161b22;
        --bg-chrome: #21262d;
        --border: #30363d;
        --fg: #e6edf3;
        --fg-muted: #8b949e;
        --prompt: #79c0ff;
        --cursor: #e6edf3;
        --beam: #58a6ff;
        --step-bg: #12263a;
        --step-fg: #79c0ff;
        --ansi-black: #484f58;
        --ansi-red: #ff7b72;
        --ansi-green: #3fb950;
        --ansi-yellow: #d29922;
        --ansi-blue: #58a6ff;
        --ansi-magenta: #d2a8ff;
        --ansi-cyan: #39c5cf;
        --ansi-white: #b1bac4;
        --ansi-bright-black: #6e7681;
        --ansi-bright-red: #ffa198;
        --ansi-bright-green: #56d364;
        --ansi-bright-yellow: #e3b341;
        --ansi-bright-blue: #79c0ff;
        --ansi-bright-magenta: #d2a8ff;
        --ansi-bright-cyan: #56d4dd;
        --ansi-bright-white: #f0f6fc;
      }
    }
  `;
}

function fontStack(): string {
  // Single quotes inside the SVG attribute (which uses double quotes)
  return `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace`;
}

// ── Compile ────────────────────────────────────────────────────────────────

export function compile(spec: ChoreoSpec): string {
  if (!spec.panels?.length) throw new Error("panels required");
  if (!spec.loopSeconds || spec.loopSeconds <= 0) throw new Error("loopSeconds must be > 0");

  const { width, height, geos } = layoutPanels(spec);
  const beats = buildTimeline(spec);
  const duration = `${spec.loopSeconds}s`;

  const cssParts: string[] = [themeCss()];
  const bodyParts: string[] = [];

  // Canvas background
  bodyParts.push(
    `<rect width="${width}" height="${height}" fill="var(--bg-canvas)" rx="16"/>`,
  );

  // Panel chrome + content
  for (let i = 0; i < geos.length; i++) {
    const g = geos[i]!;
    const { panel, rect } = g;
    const clipId = `clip-${panel.id}`;

    bodyParts.push(`
      <g class="panel" id="panel-${esc(panel.id)}">
        <rect x="${rect.x}" y="${rect.y}" width="${rect.w}" height="${rect.h}"
              rx="${RADIUS}" fill="var(--bg-panel)" stroke="var(--border)" stroke-width="1"/>
        <rect x="${rect.x}" y="${rect.y}" width="${rect.w}" height="${CHROME_H}"
              rx="${RADIUS}" fill="var(--bg-chrome)"/>
        <rect x="${rect.x}" y="${rect.y + CHROME_H - 8}" width="${rect.w}" height="8"
              fill="var(--bg-chrome)"/>
        <circle cx="${rect.x + 18}" cy="${rect.y + CHROME_H / 2}" r="5" fill="var(--dot-r)"/>
        <circle cx="${rect.x + 36}" cy="${rect.y + CHROME_H / 2}" r="5" fill="var(--dot-y)"/>
        <circle cx="${rect.x + 54}" cy="${rect.y + CHROME_H / 2}" r="5" fill="var(--dot-g)"/>
        ${
          panel.step
            ? `<g>
          <rect x="${rect.x + rect.w - 36}" y="${rect.y + 8}" width="22" height="20" rx="6"
                fill="var(--step-bg)"/>
          <text x="${rect.x + rect.w - 25}" y="${rect.y + 22}" text-anchor="middle"
                font-family="${fontStack()}" font-size="11" font-weight="700"
                fill="var(--step-fg)">${esc(panel.step)}</text>
        </g>`
            : ""
        }
        <text x="${rect.x + 72}" y="${rect.y + 23}"
              font-family="${fontStack()}" font-size="12" font-weight="600"
              fill="var(--fg-muted)">${esc(panel.title)}</text>
        <clipPath id="${clipId}">
          <rect x="${rect.x + 1}" y="${rect.y + CHROME_H}" width="${rect.w - 2}"
                height="${rect.h - CHROME_H - 1}" rx="0"/>
        </clipPath>
        <g clip-path="url(#${clipId})">
          ${renderPanelContent(g, i, beats, duration, cssParts)}
        </g>
      </g>`);
  }

  // Beams
  for (let i = 0; i < geos.length; i++) {
    const g = geos[i]!;
    if (!g.panel.connectFrom) continue;
    const from = geos.find((x) => x.panel.id === g.panel.connectFrom);
    if (!from) continue;
    const beamBeat = beats.find((b) => b.panelIndex === i && b.kind === "beam");
    bodyParts.push(renderBeam(from, g, beamBeat, duration, cssParts, i));
  }

  // Global fade for reset
  const resetBeat = beats.find((b) => b.kind === "reset");
  if (resetBeat) {
    cssParts.push(`
      .stage {
        animation: stage-fade ${duration} linear infinite;
      }
      @keyframes stage-fade {
        0%, ${pct(resetBeat.start)} { opacity: 1; }
        ${pct(resetBeat.end)} { opacity: 0; }
        100% { opacity: 0; }
      }
    `);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"
     viewBox="0 0 ${width} ${height}" role="img"
     aria-label="Choreo terminal storyboard">
  <title>Choreo</title>
  <desc>Animated multi-panel terminal storyboard generated by choreo.</desc>
  <style><![CDATA[
${cssParts.join("\n")}
    text { font-variant-ligatures: none; }
  ]]></style>
  <g class="stage">
${bodyParts.join("\n")}
  </g>
</svg>
`;
}

function renderPanelContent(
  g: PanelGeo,
  panelIndex: number,
  beats: Beat[],
  duration: string,
  cssParts: string[],
): string {
  const { panel, contentX, contentY, lineH } = g;
  const prompt = panel.prompt ?? "$ ";
  const typeBeat = beats.find((b) => b.panelIndex === panelIndex && b.kind === "type");
  const streamBeats = beats.filter((b) => b.panelIndex === panelIndex && b.kind === "stream");
  const holdBeat = beats.find((b) => b.kind === "hold");
  const resetBeat = beats.find((b) => b.kind === "reset");

  const typeStart = typeBeat?.start ?? 0;
  const typeEnd = typeBeat?.end ?? 0.1;
  const revealEnd = holdBeat?.end ?? 0.9;
  const resetStart = resetBeat?.start ?? 0.97;

  const cmdId = `cmd-${panel.id}`;
  const cursorId = `cur-${panel.id}`;

  // Typing: reveal characters via clip-path width animation
  // Approximate mono char width at 13px ≈ 7.8px
  const charW = 7.8;
  const promptW = prompt.length * charW;
  const cmdW = Math.max(1, panel.command.length * charW);

  cssParts.push(`
    #${cmdId}-clip rect {
      animation: ${cmdId}-type ${duration} linear infinite;
    }
    @keyframes ${cmdId}-type {
      0%, ${pct(typeStart)} { width: 0; }
      ${pct(typeEnd)} { width: ${cmdW.toFixed(1)}px; }
      ${pct(revealEnd)} { width: ${cmdW.toFixed(1)}px; }
      ${pct(resetStart)}, 100% { width: 0; }
    }
    #${cursorId} {
      animation: ${cursorId}-move ${duration} linear infinite,
                 ${cursorId}-blink ${duration} linear infinite;
    }
    @keyframes ${cursorId}-move {
      0%, ${pct(typeStart)} { transform: translateX(0); opacity: 1; }
      ${pct(typeEnd)} { transform: translateX(${cmdW.toFixed(1)}px); opacity: 1; }
      ${pct(Math.min(typeEnd + 0.02, revealEnd))} { transform: translateX(${cmdW.toFixed(1)}px); opacity: 0; }
      ${pct(revealEnd)} { opacity: 0; }
      ${pct(resetStart)}, 100% { transform: translateX(0); opacity: 0; }
    }
    @keyframes ${cursorId}-blink {
      0%, ${pct(typeStart)} { opacity: 1; }
      ${pct(typeStart + (typeEnd - typeStart) * 0.25)} { opacity: 0; }
      ${pct(typeStart + (typeEnd - typeStart) * 0.5)} { opacity: 1; }
      ${pct(typeStart + (typeEnd - typeStart) * 0.75)} { opacity: 0; }
      ${pct(typeEnd)} { opacity: 1; }
      ${pct(Math.min(typeEnd + 0.02, revealEnd))}, 100% { opacity: 0; }
    }
  `);

  const parts: string[] = [];

  // Prompt + command row
  parts.push(`
    <text x="${contentX}" y="${contentY + 12}"
          font-family="${fontStack()}" font-size="13" fill="var(--prompt)">${esc(prompt)}</text>
    <clipPath id="${cmdId}-clip">
      <rect x="${contentX + promptW}" y="${contentY - 4}" width="0" height="22"/>
    </clipPath>
    <text x="${contentX + promptW}" y="${contentY + 12}"
          clip-path="url(#${cmdId}-clip)"
          font-family="${fontStack()}" font-size="13" fill="var(--fg)">${esc(panel.command)}</text>
    <rect id="${cursorId}" x="${contentX + promptW}" y="${contentY - 1}"
          width="7" height="15" fill="var(--cursor)" opacity="0"/>
  `);

  // Output lines — each fades/slides in at its stream beat
  for (let li = 0; li < panel.lines.length; li++) {
    const line = panel.lines[li]!;
    const y = contentY + lineH + 8 + li * lineH;
    const lineId = `ln-${panel.id}-${li}`;
    const sb = streamBeats.find((b) => b.lineIndex === li);
    const start = sb?.start ?? typeEnd;
    const end = sb?.end ?? typeEnd + 0.05;

    cssParts.push(`
      #${lineId} {
        animation: ${lineId}-in ${duration} linear infinite;
      }
      @keyframes ${lineId}-in {
        0%, ${pct(start)} { opacity: 0; transform: translateY(4px); }
        ${pct(end)} { opacity: 1; transform: translateY(0); }
        ${pct(revealEnd)} { opacity: 1; transform: translateY(0); }
        ${pct(resetStart)}, 100% { opacity: 0; transform: translateY(0); }
      }
    `);

    const spans = line.tokens
      .map((t) => {
        const fill = colorVar(t.color);
        const weight = t.bold ? ' font-weight="700"' : "";
        const opacity = t.dim ? ' opacity="0.65"' : "";
        return `<tspan fill="${fill}"${weight}${opacity}>${esc(t.text)}</tspan>`;
      })
      .join("");

    parts.push(`
      <text id="${lineId}" x="${contentX}" y="${y + 12}"
            font-family="${fontStack()}" font-size="13" fill="var(--fg)"
            opacity="0">${spans || ""}</text>
    `);
  }

  return parts.join("\n");
}

/** Pick nearest edge midpoints so stacked and side-by-side beams look natural. */
function beamAnchors(from: Rect, to: Rect): { x1: number; y1: number; x2: number; y2: number } {
  const fromCx = from.x + from.w / 2;
  const fromCy = from.y + from.h / 2;
  const toCx = to.x + to.w / 2;
  const toCy = to.y + to.h / 2;
  const dx = toCx - fromCx;
  const dy = toCy - fromCy;

  if (Math.abs(dy) > Math.abs(dx) * 0.85) {
    // Mostly vertical (stacked panels)
    if (dy > 0) {
      return {
        x1: fromCx,
        y1: from.y + from.h,
        x2: toCx,
        y2: to.y,
      };
    }
    return {
      x1: fromCx,
      y1: from.y,
      x2: toCx,
      y2: to.y + to.h,
    };
  }

  // Mostly horizontal
  if (dx >= 0) {
    return {
      x1: from.x + from.w,
      y1: fromCy,
      x2: to.x,
      y2: toCy,
    };
  }
  return {
    x1: from.x,
    y1: fromCy,
    x2: to.x + to.w,
    y2: toCy,
  };
}

function renderBeam(
  from: PanelGeo,
  to: PanelGeo,
  beat: Beat | undefined,
  duration: string,
  cssParts: string[],
  index: number,
): string {
  const { x1, y1, x2, y2 } = beamAnchors(from.rect, to.rect);
  const mx = (x1 + x2) / 2;
  const d = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
  const id = `beam-${index}`;
  const start = beat?.start ?? 0.4;
  const end = beat?.end ?? 0.5;
  const holdBeatEnd = 0.9;
  const pathLen = Math.hypot(x2 - x1, y2 - y1) + Math.abs(y2 - y1) * 0.35 + Math.abs(x2 - x1) * 0.15;

  cssParts.push(`
    #${id} {
      stroke-dasharray: ${pathLen.toFixed(1)};
      stroke-dashoffset: ${pathLen.toFixed(1)};
      animation: ${id}-draw ${duration} linear infinite;
    }
    @keyframes ${id}-draw {
      0%, ${pct(start)} { stroke-dashoffset: ${pathLen.toFixed(1)}; opacity: 0.2; }
      ${pct(end)} { stroke-dashoffset: 0; opacity: 1; }
      ${pct(holdBeatEnd)} { stroke-dashoffset: 0; opacity: 0.85; }
      97%, 100% { stroke-dashoffset: ${pathLen.toFixed(1)}; opacity: 0; }
    }
  `);

  return `
    <path id="${id}" d="${d}" fill="none" stroke="var(--beam)"
          stroke-width="2.5" stroke-linecap="round" opacity="0"/>
  `;
}

// ── CLI ────────────────────────────────────────────────────────────────────

function printHelp() {
  console.error(`Usage: compile.ts <choreo.json> [-o out.svg]`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
    printHelp();
    process.exit(args.length === 0 ? 1 : 0);
  }

  let input: string | undefined;
  let out: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "-o" || a === "--out") {
      out = args[++i];
    } else if (!a.startsWith("-")) {
      input = a;
    } else {
      console.error(`Unknown flag: ${a}`);
      printHelp();
      process.exit(1);
    }
  }

  if (!input) {
    printHelp();
    process.exit(1);
  }

  const raw = readFileSync(resolve(input), "utf8");
  const spec = JSON.parse(raw) as ChoreoSpec;
  const svg = compile(spec);
  const dest = out ? resolve(out) : resolve(input.replace(/\.json$/i, ".svg"));
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, svg, "utf8");
  const kb = (Buffer.byteLength(svg, "utf8") / 1024).toFixed(1);
  console.error(`Wrote ${dest} (${kb} KB, ${spec.loopSeconds}s loop, ${spec.panels.length} panels)`);
}

const isDirect =
  process.argv[1]?.endsWith("compile.ts") ||
  process.argv[1]?.endsWith("choreo-compile") ||
  process.argv[1]?.includes("/compile.");

if (isDirect) {
  try {
    main();
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}
