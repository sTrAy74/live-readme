#!/usr/bin/env npx tsx
/**
 * Compile a storyboard into a pair of GitHub-safe animated SVGs.
 *
 * Motion is inline SMIL (`<animate>` children). There is no `<style>` block.
 * Light and dark are two files so theme switching does not depend on a media
 * query inside the SVG.
 *
 * Usage:
 *   npx tsx skills/choreo/scripts/compile.ts <storyboard.json> [-o out.svg]
 *
 * `-o examples/hero.svg` writes `examples/hero-light.svg` and `examples/hero-dark.svg`.
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createHighlighter, type BundledLanguage, type Highlighter, type ThemedToken } from "shiki";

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
  /** `code` panels are highlighted with Shiki. Default is `terminal`. */
  type?: "terminal" | "code";
  step?: string;
  title: string;
  prompt?: string;
  command?: string;
  lines?: CapturedLine[];
  /** Source for a `code` panel. Highlighted per theme at compile time. */
  code?: string;
  lang?: string;
  /** 1-based line numbers to mark after the snippet has appeared. */
  focus?: number[];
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

export type ThemeName = "light" | "dark";

interface Theme {
  name: ThemeName;
  canvas: string;
  panel: string;
  chrome: string;
  border: string;
  fg: string;
  muted: string;
  prompt: string;
  cursor: string;
  beam: string;
  stepBg: string;
  stepFg: string;
  focus: string;
  ansi: Record<string, string>;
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

interface Beat {
  panelIndex: number;
  kind: "type" | "stream" | "beam" | "hold" | "reset";
  start: number;
  end: number;
  lineIndex?: number;
}

const PAD = 16;
const GAP = 14;
const CHROME_H = 36;
const RADIUS = 12;
const FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

const LIGHT: Theme = {
  name: "light",
  canvas: "#f4f5f7",
  panel: "#ffffff",
  chrome: "#eef0f3",
  border: "#d0d7de",
  fg: "#1f2328",
  muted: "#656d76",
  prompt: "#0550ae",
  cursor: "#1f2328",
  beam: "#0969da",
  stepBg: "#ddf4ff",
  stepFg: "#0550ae",
  focus: "#ddf4ff",
  ansi: {
    black: "#24292f",
    red: "#cf222e",
    green: "#116329",
    yellow: "#4d2d00",
    blue: "#0550ae",
    magenta: "#8250df",
    cyan: "#1b7c83",
    white: "#6e7781",
    "bright-black": "#656d76",
    "bright-red": "#a40e26",
    "bright-green": "#1a7f37",
    "bright-yellow": "#9a6700",
    "bright-blue": "#0969da",
    "bright-magenta": "#8250df",
    "bright-cyan": "#3192aa",
    "bright-white": "#1f2328",
  },
};

const DARK: Theme = {
  name: "dark",
  canvas: "#0d1117",
  panel: "#161b22",
  chrome: "#21262d",
  border: "#30363d",
  fg: "#e6edf3",
  muted: "#8b949e",
  prompt: "#79c0ff",
  cursor: "#e6edf3",
  beam: "#58a6ff",
  stepBg: "#12263a",
  stepFg: "#79c0ff",
  focus: "#264f78",
  ansi: {
    black: "#484f58",
    red: "#ff7b72",
    green: "#3fb950",
    yellow: "#d29922",
    blue: "#58a6ff",
    magenta: "#d2a8ff",
    cyan: "#39c5cf",
    white: "#b1bac4",
    "bright-black": "#6e7681",
    "bright-red": "#ffa198",
    "bright-green": "#56d364",
    "bright-yellow": "#e3b341",
    "bright-blue": "#79c0ff",
    "bright-magenta": "#d2a8ff",
    "bright-cyan": "#56d4dd",
    "bright-white": "#f0f6fc",
  },
};

function layoutPanels(spec: ChoreoSpec): { width: number; height: number; geos: PanelGeo[] } {
  const width = spec.width ?? 890;
  const panels = spec.panels;
  if (panels.length === 0) throw new Error("storyboard needs at least one panel");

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
    height = height || 420;
    const leftW = Math.floor((width - PAD * 2 - GAP) * 0.48);
    const rightX = PAD + leftW + GAP;
    const rightW = width - PAD - rightX;
    const rightH = Math.floor((height - PAD * 2 - GAP) / 2);
    geos.push(makeGeo(panels[0]!, { x: PAD, y: PAD, w: leftW, h: height - PAD * 2 }));
    if (panels[1]) geos.push(makeGeo(panels[1], { x: rightX, y: PAD, w: rightW, h: rightH }));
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

function buildTimeline(spec: ChoreoSpec): Beat[] {
  const panels = spec.panels;
  const holdSeconds = spec.holdSeconds ?? Math.min(3, spec.loopSeconds * 0.25);
  const resetSeconds = 0.4;
  const activeSeconds = Math.max(0.5, spec.loopSeconds - holdSeconds - resetSeconds);
  const weights = panels.map((p) => weightOf(p).total);
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  const beats: Beat[] = [];
  let cursor = 0;
  const activeFrac = activeSeconds / spec.loopSeconds;
  const holdFrac = holdSeconds / spec.loopSeconds;
  const resetFrac = resetSeconds / spec.loopSeconds;

  for (let i = 0; i < panels.length; i++) {
    const p = panels[i]!;
    const share = (weights[i]! / totalW) * activeFrac;
    const { typeW, streamW, beamW } = weightOf(p);
    const local = typeW + streamW + beamW;
    const typeDur = (typeW / local) * share;
    const streamDur = (streamW / local) * share;
    const beamDur = (beamW / local) * share;

    if (typeW > 0) {
      beats.push({ panelIndex: i, kind: "type", start: cursor, end: cursor + typeDur });
      cursor += typeDur;
    }
    const lineCount = p.lines?.length ?? 0;
    const perLine = streamDur / Math.max(1, lineCount);
    for (let li = 0; li < lineCount; li++) {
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

  cursor = activeFrac;
  beats.push({ panelIndex: -1, kind: "hold", start: cursor, end: cursor + holdFrac });
  cursor += holdFrac;
  beats.push({
    panelIndex: -1,
    kind: "reset",
    start: cursor,
    end: Math.min(1, cursor + resetFrac),
  });
  return beats;
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** keyTimes must start at 0, end at 1, and never decrease. */
function animate(
  attributeName: string,
  dur: string,
  keys: Array<[number, string]>,
  calc: "linear" | "discrete" = "linear",
): string {
  const ordered = [...keys].sort((a, b) => a[0] - b[0]);
  const pairs: Array<[number, string]> = [];
  for (const [rawT, value] of ordered) {
    const t = Math.max(0, Math.min(1, rawT));
    const prev = pairs[pairs.length - 1];
    if (prev && t < prev[0]) continue;
    pairs.push([t, value]);
  }
  if (pairs.length === 0) pairs.push([0, "0"], [1, "0"]);
  if (pairs[0]![0] > 0) pairs.unshift([0, pairs[0]![1]]);
  if (pairs[pairs.length - 1]![0] < 1) pairs.push([1, pairs[pairs.length - 1]![1]]);

  const keyTimes = pairs.map((p) => p[0].toFixed(4)).join(";");
  const values = pairs.map((p) => p[1]).join(";");
  return `<animate attributeName="${attributeName}" dur="${dur}" repeatCount="indefinite" calcMode="${calc}" keyTimes="${keyTimes}" values="${values}"/>`;
}

function weightOf(panel: Panel): { typeW: number; streamW: number; beamW: number; total: number } {
  const typeW = panel.type === "code" ? 0 : Math.max(8, (panel.command ?? "").length);
  const streamW = Math.max(1, panel.lines?.length ?? 0) * 6;
  const beamW = panel.connectFrom ? 4 : 0;
  return { typeW, streamW, beamW, total: typeW + streamW + beamW };
}

let highlighterChain: Promise<Highlighter | undefined> = Promise.resolve(undefined);

async function highlighterFor(langs: string[]): Promise<Highlighter> {
  let resolveNext: (value: Highlighter | undefined) => void = () => {};
  const prev = highlighterChain;
  highlighterChain = new Promise((resolve) => {
    resolveNext = resolve;
  });
  const existing = await prev;
  const highlighter =
    existing ??
    (await createHighlighter({
      themes: ["github-light", "github-dark"],
      langs: langs.length > 0 ? langs : ["plaintext"],
    }));
  for (const lang of langs) {
    const loaded = highlighter.getLoadedLanguages() as string[];
    if (!loaded.includes(lang)) await highlighter.loadLanguage(lang as never);
  }
  resolveNext(highlighter);
  return highlighter;
}

async function paintCode(spec: ChoreoSpec, themeName: ThemeName): Promise<ChoreoSpec> {
  const codePanels = spec.panels.filter((panel) => panel.type === "code");
  if (codePanels.length === 0) return spec;
  const langs = [...new Set(codePanels.map((panel) => panel.lang || "plaintext"))];
  const highlighter = await highlighterFor(langs);
  const shikiTheme = themeName === "dark" ? "github-dark" : "github-light";
  return {
    ...spec,
    panels: spec.panels.map((panel) => {
      if (panel.type !== "code") return panel;
      if (!panel.code?.trim()) throw new Error(`code panel "${panel.id}" needs code`);
      const { tokens } = highlighter.codeToTokens(panel.code, {
        lang: (panel.lang || "plaintext") as BundledLanguage,
        theme: shikiTheme,
      });
      const rows = panel.code.endsWith("\n") ? tokens.slice(0, -1) : tokens;
      return {
        ...panel,
        lines: rows.map((row) => ({ tokens: row.map(tokenFrom) })),
      };
    }),
  };
}

function tokenFrom(token: ThemedToken): Token {
  const next: Token = { text: token.content, color: token.color };
  if ((token.fontStyle ?? 0) & 2) next.bold = true;
  return next;
}

function fillFor(theme: Theme, color?: string): string {
  if (!color) return theme.fg;
  if (theme.ansi[color]) return theme.ansi[color];
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color)) return color;
  return theme.fg;
}

export async function compile(spec: ChoreoSpec, theme: Theme = LIGHT): Promise<string> {
  if (!spec.panels?.length) throw new Error("panels required");
  if (!spec.loopSeconds || spec.loopSeconds <= 0) throw new Error("loopSeconds must be > 0");

  spec = await paintCode(spec, theme.name);
  const { width, height, geos } = layoutPanels(spec);
  const beats = buildTimeline(spec);
  const dur = `${spec.loopSeconds}s`;
  const reset = beats.find((b) => b.kind === "reset");
  const resetStart = reset?.start ?? 0.96;
  const parts: string[] = [];
  parts.push(`<rect width="${width}" height="${height}" rx="16" fill="${theme.canvas}"/>`);

  for (let i = 0; i < geos.length; i++) {
    parts.push(renderPanel(geos[i]!, i, beats, dur, theme));
  }

  for (let i = 0; i < geos.length; i++) {
    const g = geos[i]!;
    if (!g.panel.connectFrom) continue;
    const from = geos.find((x) => x.panel.id === g.panel.connectFrom);
    if (!from) continue;
    const beamBeat = beats.find((b) => b.panelIndex === i && b.kind === "beam");
    parts.push(renderBeam(from, g, beamBeat, dur, theme, resetStart));
  }

  const fade = animate("opacity", dur, [
    [0, "1"],
    [resetStart, "1"],
    [Math.min(0.999, reset?.end ?? 1), "0"],
    [1, "0"],
  ]);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Terminal storyboard">
  <title>live-readme</title>
  <desc>Animated terminal storyboard. Theme: ${theme.name}. Motion is SMIL.</desc>
  <g>
    ${fade}
    ${parts.join("\n")}
  </g>
</svg>
`;
}

export async function compilePair(spec: ChoreoSpec): Promise<{ light: string; dark: string }> {
  const light = await compile(spec, LIGHT);
  const dark = await compile(spec, DARK);
  return { light, dark };
}

function renderPanel(
  g: PanelGeo,
  panelIndex: number,
  beats: Beat[],
  dur: string,
  theme: Theme,
): string {
  const { panel, rect } = g;
  const clipId = `clip-${panel.id}`;
  const step =
    panel.step === undefined
      ? ""
      : `<g>
          <rect x="${rect.x + rect.w - 36}" y="${rect.y + 8}" width="22" height="20" rx="6" fill="${theme.stepBg}"/>
          <text x="${rect.x + rect.w - 25}" y="${rect.y + 22}" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="700" fill="${theme.stepFg}">${esc(panel.step)}</text>
        </g>`;

  return `<g id="panel-${esc(panel.id)}">
    <rect x="${rect.x}" y="${rect.y}" width="${rect.w}" height="${rect.h}" rx="${RADIUS}" fill="${theme.panel}" stroke="${theme.border}" stroke-width="1"/>
    <rect x="${rect.x}" y="${rect.y}" width="${rect.w}" height="${CHROME_H}" rx="${RADIUS}" fill="${theme.chrome}"/>
    <rect x="${rect.x}" y="${rect.y + CHROME_H - 8}" width="${rect.w}" height="8" fill="${theme.chrome}"/>
    <circle cx="${rect.x + 18}" cy="${rect.y + CHROME_H / 2}" r="5" fill="#ff5f57"/>
    <circle cx="${rect.x + 36}" cy="${rect.y + CHROME_H / 2}" r="5" fill="#febc2e"/>
    <circle cx="${rect.x + 54}" cy="${rect.y + CHROME_H / 2}" r="5" fill="#28c840"/>
    ${step}
    <text x="${rect.x + 72}" y="${rect.y + 23}" font-family="${FONT}" font-size="12" font-weight="600" fill="${theme.muted}">${esc(panel.title)}</text>
    <clipPath id="${clipId}"><rect x="${rect.x + 1}" y="${rect.y + CHROME_H}" width="${rect.w - 2}" height="${rect.h - CHROME_H - 1}"/></clipPath>
    <g clip-path="url(#${clipId})">
      ${panel.type === "code" ? renderCode(g, panelIndex, beats, dur, theme) : renderTerminal(g, panelIndex, beats, dur, theme)}
    </g>
  </g>`;
}

function renderCode(
  g: PanelGeo,
  panelIndex: number,
  beats: Beat[],
  dur: string,
  theme: Theme,
): string {
  const { panel, contentX, contentY, contentW, lineH } = g;
  const lines = panel.lines ?? [];
  const reset = beats.find((b) => b.kind === "reset");
  const resetStart = reset?.start ?? 0.9;
  const streams = beats.filter((b) => b.panelIndex === panelIndex && b.kind === "stream");
  const focusAt = streams.length > 0 ? Math.max(...streams.map((b) => b.end)) : 0.3;
  const chunks: string[] = [];

  for (const lineNo of panel.focus ?? []) {
    if (lineNo < 1 || lineNo > lines.length) continue;
    const y = contentY + (lineNo - 1) * lineH - 3;
    chunks.push(`<rect x="${contentX - 8}" y="${y}" width="${contentW + 8}" height="${lineH}" rx="4" fill="${theme.focus}" opacity="0">
      ${animate("opacity", dur, [
        [0, "0"],
        [focusAt, "0"],
        [Math.min(1, focusAt + 0.04), "1"],
        [resetStart, "1"],
        [1, "0"],
      ])}
    </rect>`);
  }

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li]!;
    const y = contentY + li * lineH + 12;
    const sb = streams.find((b) => b.lineIndex === li);
    const start = sb?.start ?? 0;
    const end = sb?.end ?? Math.min(1, start + 0.04);
    const spans = line.tokens
      .map((t) => {
        const fill = fillFor(theme, t.color);
        const weight = t.bold ? ' font-weight="700"' : "";
        return `<tspan fill="${fill}"${weight}>${esc(t.text)}</tspan>`;
      })
      .join("");
    chunks.push(`<text x="${contentX}" y="${y}" font-family="${FONT}" font-size="13" fill="${theme.fg}" opacity="0">
      ${animate("opacity", dur, [
        [0, "0"],
        [start, "0"],
        [end, "1"],
        [resetStart, "1"],
        [1, "0"],
      ])}
      ${spans || " "}
    </text>`);
  }
  return chunks.join("\n");
}

function renderTerminal(
  g: PanelGeo,
  panelIndex: number,
  beats: Beat[],
  dur: string,
  theme: Theme,
): string {
  const { panel, contentX, contentY, lineH } = g;
  const command = panel.command ?? "";
  const prompt = panel.prompt ?? "$ ";
  const typeBeat = beats.find((b) => b.panelIndex === panelIndex && b.kind === "type");
  const streamBeats = beats.filter((b) => b.panelIndex === panelIndex && b.kind === "stream");
  const hold = beats.find((b) => b.kind === "hold");
  const reset = beats.find((b) => b.kind === "reset");
  const typeStart = typeBeat?.start ?? 0;
  const typeEnd = typeBeat?.end ?? 0.1;
  const resetStart = reset?.start ?? hold?.end ?? 0.9;

  const charW = 7.8;
  const promptW = prompt.length * charW;
  const cmdW = Math.max(1, command.length * charW).toFixed(1);
  const clipId = `cmd-${panel.id}`;
  const cursorX = (contentX + promptW).toFixed(1);
  const cursorEnd = (contentX + promptW + Number(cmdW)).toFixed(1);

  const chunks: string[] = [];
  chunks.push(
    `<text x="${contentX}" y="${contentY + 12}" font-family="${FONT}" font-size="13" fill="${theme.prompt}">${esc(prompt)}</text>`,
  );
  chunks.push(`<clipPath id="${clipId}">
    <rect x="${cursorX}" y="${contentY - 4}" width="0" height="22">
      ${animate("width", dur, [
        [0, "0"],
        [typeStart, "0"],
        [typeEnd, cmdW],
        [resetStart, cmdW],
        [1, "0"],
      ])}
    </rect>
  </clipPath>`);
  chunks.push(
    `<text x="${cursorX}" y="${contentY + 12}" clip-path="url(#${clipId})" font-family="${FONT}" font-size="13" fill="${theme.fg}">${esc(command)}</text>`,
  );

  const blink: Array<[number, string]> = [[0, typeStart <= 0 ? "1" : "0"]];
  const span = Math.max(0.02, typeEnd - typeStart);
  const flips = 4;
  for (let i = 0; i <= flips; i++) {
    const t = typeStart + (span * i) / flips;
    blink.push([t, i % 2 === 0 ? "1" : "0"]);
  }
  blink.push([Math.min(1, typeEnd + 0.01), "0"], [1, "0"]);

  chunks.push(`<g>
    <rect x="${cursorX}" y="${contentY - 1}" width="7" height="15" fill="${theme.cursor}">
      ${animate("x", dur, [
        [0, cursorX],
        [typeStart, cursorX],
        [typeEnd, cursorEnd],
        [resetStart, cursorEnd],
        [1, cursorX],
      ])}
      ${animate("opacity", dur, blink, "discrete")}
    </rect>
  </g>`);

  const lines = panel.lines ?? [];
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li]!;
    const y = contentY + lineH + 8 + li * lineH + 12;
    const sb = streamBeats.find((b) => b.lineIndex === li);
    const start = sb?.start ?? typeEnd;
    const end = sb?.end ?? Math.min(1, typeEnd + 0.04);
    const spans = line.tokens
      .map((t) => {
        const fill = fillFor(theme, t.color);
        const weight = t.bold ? ' font-weight="700"' : "";
        const opacity = t.dim ? ' fill-opacity="0.65"' : "";
        return `<tspan fill="${fill}"${weight}${opacity}>${esc(t.text)}</tspan>`;
      })
      .join("");
    chunks.push(`<text x="${contentX}" y="${y}" font-family="${FONT}" font-size="13" fill="${theme.fg}" opacity="0">
      ${animate("opacity", dur, [
        [0, "0"],
        [start, "0"],
        [end, "1"],
        [resetStart, "1"],
        [1, "0"],
      ])}
      ${spans}
    </text>`);
  }

  return chunks.join("\n");
}

function beamAnchors(from: Rect, to: Rect): { x1: number; y1: number; x2: number; y2: number } {
  const fromCx = from.x + from.w / 2;
  const fromCy = from.y + from.h / 2;
  const toCx = to.x + to.w / 2;
  const toCy = to.y + to.h / 2;
  const dx = toCx - fromCx;
  const dy = toCy - fromCy;
  if (Math.abs(dy) > Math.abs(dx) * 0.85) {
    return dy > 0
      ? { x1: fromCx, y1: from.y + from.h, x2: toCx, y2: to.y }
      : { x1: fromCx, y1: from.y, x2: toCx, y2: to.y + to.h };
  }
  return dx >= 0
    ? { x1: from.x + from.w, y1: fromCy, x2: to.x, y2: toCy }
    : { x1: from.x, y1: fromCy, x2: to.x + to.w, y2: toCy };
}

function renderBeam(
  from: PanelGeo,
  to: PanelGeo,
  beat: Beat | undefined,
  dur: string,
  theme: Theme,
  resetStart: number,
): string {
  const { x1, y1, x2, y2 } = beamAnchors(from.rect, to.rect);
  const mx = (x1 + x2) / 2;
  const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${mx.toFixed(1)} ${y1.toFixed(1)}, ${mx.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  const start = beat?.start ?? 0.4;
  const end = beat?.end ?? 0.5;
  const pathLen = Math.max(24, Math.hypot(x2 - x1, y2 - y1) * 1.25).toFixed(1);
  return `<path d="${d}" fill="none" stroke="${theme.beam}" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="${pathLen}" stroke-dashoffset="${pathLen}" opacity="0">
    ${animate("stroke-dashoffset", dur, [
      [0, pathLen],
      [start, pathLen],
      [end, "0"],
      [resetStart, "0"],
      [1, pathLen],
    ])}
    ${animate("opacity", dur, [
      [0, "0"],
      [start, "0"],
      [end, "1"],
      [resetStart, "1"],
      [1, "0"],
    ])}
  </path>`;
}

function pairPaths(out: string): { light: string; dark: string } {
  const abs = resolve(out);
  const stem = abs.replace(/-(light|dark)\.svg$/i, "").replace(/\.svg$/i, "");
  return { light: `${stem}-light.svg`, dark: `${stem}-dark.svg` };
}

function printHelp() {
  console.error("Usage: compile.ts <storyboard.json> [-o out.svg]");
  console.error("Writes <stem>-light.svg and <stem>-dark.svg (SMIL, no CSS).");
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
    printHelp();
    process.exit(args.length === 0 ? 1 : 0);
  }

  let input: string | undefined;
  let out: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "-o" || a === "--out") out = args[++i];
    else if (!a.startsWith("-")) input = a;
    else {
      console.error(`Unknown flag: ${a}`);
      printHelp();
      process.exit(1);
    }
  }
  if (!input) {
    printHelp();
    process.exit(1);
  }

  const spec = JSON.parse(readFileSync(resolve(input), "utf8")) as ChoreoSpec;
  const pair = await compilePair(spec);
  const dest = pairPaths(out ?? input.replace(/\.json$/i, ".svg"));
  mkdirSync(dirname(dest.light), { recursive: true });
  writeFileSync(dest.light, pair.light, "utf8");
  writeFileSync(dest.dark, pair.dark, "utf8");
  const kb = (file: string) => (Buffer.byteLength(file, "utf8") / 1024).toFixed(1);
  console.error(
    `Wrote ${dest.light} (${kb(pair.light)} KB) and ${dest.dark} (${kb(pair.dark)} KB), ${spec.loopSeconds}s, ${spec.panels.length} panels`,
  );
}

const isDirect =
  process.argv[1]?.endsWith("compile.ts") ||
  process.argv[1]?.endsWith("choreo-compile") ||
  process.argv[1]?.includes("/compile.");

if (isDirect) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
