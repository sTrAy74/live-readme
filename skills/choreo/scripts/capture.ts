#!/usr/bin/env npx tsx
/**
 * Capture a real CLI run with ANSI preserved as structured tokens.
 *
 * Usage:
 *   npx tsx skills/choreo/scripts/capture.ts [--cwd <dir>] [--cols N] [--out file.json] -- <command> [args...]
 *
 * Output JSON shape matches choreo panel `lines` / `command` fields.
 */

import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { homedir } from "node:os";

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
  color?: AnsiColor;
  bold?: boolean;
  dim?: boolean;
}

export interface CapturedLine {
  tokens: Token[];
}

export interface CaptureResult {
  command: string;
  exitCode: number | null;
  cols: number;
  lines: CapturedLine[];
  raw: string;
}

const BASIC_FG: Record<number, AnsiColor> = {
  30: "black",
  31: "red",
  32: "green",
  33: "yellow",
  34: "blue",
  35: "magenta",
  36: "cyan",
  37: "white",
  90: "bright-black",
  91: "bright-red",
  92: "bright-green",
  93: "bright-yellow",
  94: "bright-blue",
  95: "bright-magenta",
  96: "bright-cyan",
  97: "bright-white",
};

interface Style {
  color?: AnsiColor;
  bold?: boolean;
  dim?: boolean;
}

function applySgr(style: Style, params: number[]): Style {
  const next: Style = { ...style };
  if (params.length === 0) params = [0];

  for (let i = 0; i < params.length; i++) {
    const p = params[i]!;
    if (p === 0) {
      next.color = undefined;
      next.bold = undefined;
      next.dim = undefined;
    } else if (p === 1) {
      next.bold = true;
    } else if (p === 2) {
      next.dim = true;
    } else if (p === 22) {
      next.bold = undefined;
      next.dim = undefined;
    } else if (p === 39) {
      next.color = undefined;
    } else if (BASIC_FG[p]) {
      next.color = BASIC_FG[p];
    } else if (p === 38) {
      // 256-color / truecolor — map coarsely to nearest named color
      const mode = params[i + 1];
      if (mode === 5 && params[i + 2] !== undefined) {
        next.color = map256(params[i + 2]!);
        i += 2;
      } else if (mode === 2 && params[i + 4] !== undefined) {
        next.color = mapRgb(params[i + 2]!, params[i + 3]!, params[i + 4]!);
        i += 4;
      }
    }
  }
  return next;
}

function map256(n: number): AnsiColor {
  if (n < 16) {
    const map: AnsiColor[] = [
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
    ];
    return map[n] ?? "white";
  }
  if (n >= 232) {
    return n >= 244 ? "white" : "bright-black";
  }
  // 6x6x6 cube
  const idx = n - 16;
  const r = Math.floor(idx / 36);
  const g = Math.floor((idx % 36) / 6);
  const b = idx % 6;
  if (r >= g && r >= b) return r > 3 ? "bright-red" : "red";
  if (g >= r && g >= b) return g > 3 ? "bright-green" : "green";
  if (b >= r && b >= g) return b > 3 ? "bright-blue" : "blue";
  return "white";
}

function mapRgb(r: number, g: number, b: number): AnsiColor {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max - min < 30) {
    if (max < 80) return "black";
    if (max < 160) return "bright-black";
    return "white";
  }
  if (r >= g && r >= b) return r > 180 ? "bright-red" : "red";
  if (g >= r && g >= b) return g > 180 ? "bright-green" : "green";
  return b > 180 ? "bright-cyan" : "cyan";
}

/** Strip OSC / cursor / erase sequences; keep SGR for styling. */
function stripNonSgr(input: string): string {
  return (
    input
      // OSC (] ... BEL or ST)
      .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
      // CSI sequences that aren't SGR (end with letter other than m)
      .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, (m) => (m.endsWith("m") ? m : ""))
      // lone ESC
      .replace(/\x1b(?!\[)/g, "")
  );
}

export function parseAnsiLines(raw: string): CapturedLine[] {
  const cleaned = stripNonSgr(raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n"));
  const lines = cleaned.split("\n");
  // Drop trailing empty line from final newline
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();

  const result: CapturedLine[] = [];
  let style: Style = {};

  for (const line of lines) {
    const tokens: Token[] = [];
    const re = /\x1b\[([0-9;]*)m/g;
    let last = 0;
    let match: RegExpExecArray | null;

    while ((match = re.exec(line)) !== null) {
      if (match.index > last) {
        const text = line.slice(last, match.index);
        if (text) tokens.push(tokenFrom(text, style));
      }
      const params = match[1] === "" ? [0] : match[1]!.split(";").map((n) => Number(n) || 0);
      style = applySgr(style, params);
      last = match.index + match[0].length;
    }
    if (last < line.length) {
      tokens.push(tokenFrom(line.slice(last), style));
    }
    if (tokens.length === 0) {
      tokens.push({ text: "" });
    }
    result.push({ tokens });
  }
  return result;
}

function tokenFrom(text: string, style: Style): Token {
  const t: Token = { text };
  if (style.color) t.color = style.color;
  if (style.bold) t.bold = true;
  if (style.dim) t.dim = true;
  return t;
}

export function sanitizeText(text: string, cwd?: string): string {
  let out = text;
  const home = homedir();
  if (home) {
    out = out.split(home).join("~");
  }
  if (cwd) {
    const abs = resolve(cwd);
    out = out.split(abs).join(".");
  }
  // Redact common secret-looking assignments
  out = out.replace(
    /\b([A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|API[_-]?KEY|AUTH)[A-Z0-9_]*)\s*[=:]\s*\S+/gi,
    "$1=***",
  );
  return out;
}

export function sanitizeLines(lines: CapturedLine[], cwd?: string): CapturedLine[] {
  return lines.map((line) => ({
    tokens: line.tokens.map((t) => ({ ...t, text: sanitizeText(t.text, cwd) })),
  }));
}

function parseArgs(argv: string[]) {
  const args = [...argv];
  let cwd = process.cwd();
  let cols = 72;
  let out: string | undefined;
  let commandParts: string[] = [];

  while (args.length > 0) {
    const a = args.shift()!;
    if (a === "--") {
      commandParts = args;
      break;
    }
    if (a === "--cwd") {
      cwd = resolve(args.shift() ?? cwd);
    } else if (a === "--cols") {
      cols = Number(args.shift() ?? cols) || cols;
    } else if (a === "--out" || a === "-o") {
      out = args.shift();
    } else if (a === "--help" || a === "-h") {
      printHelp();
      process.exit(0);
    } else {
      console.error(`Unknown flag: ${a}`);
      printHelp();
      process.exit(1);
    }
  }

  if (commandParts.length === 0) {
    console.error("Missing command after --");
    printHelp();
    process.exit(1);
  }

  return { cwd, cols, out, commandParts };
}

function printHelp() {
  console.error(`Usage: capture.ts [--cwd <dir>] [--cols N] [--out file.json] -- <command> [args...]`);
}

async function runCapture(
  commandParts: string[],
  cwd: string,
  cols: number,
): Promise<CaptureResult> {
  const command = commandParts.map(shellQuote).join(" ");
  const env = {
    ...process.env,
    FORCE_COLOR: "1",
    CLICOLOR_FORCE: "1",
    TERM: "xterm-256color",
    COLUMNS: String(cols),
    LINES: "24",
    NO_UPDATE_NOTIFIER: "1",
  };

  const { exitCode, output } = await spawnWithCode(commandParts, cwd, env);
  const sanitized = sanitizeText(output, cwd);
  const lines = sanitizeLines(parseAnsiLines(sanitized), cwd);

  return {
    command: sanitizeText(command, cwd),
    exitCode,
    cols,
    lines,
    raw: sanitized,
  };
}

function spawnWithCode(
  commandParts: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): Promise<{ exitCode: number | null; output: string }> {
  return new Promise((resolveP, reject) => {
    const child = spawn(commandParts[0]!, commandParts.slice(1), {
      cwd,
      env,
      shell: false,
    });
    let buf = "";
    child.stdout.on("data", (d: Buffer) => {
      buf += d.toString("utf8");
    });
    child.stderr.on("data", (d: Buffer) => {
      buf += d.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => resolveP({ exitCode: code, output: buf }));
  });
}

function shellQuote(s: string): string {
  if (/^[A-Za-z0-9_./:@=-]+$/.test(s)) return s;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

async function main() {
  const { cwd, cols, out, commandParts } = parseArgs(process.argv.slice(2));
  const result = await runCapture(commandParts, cwd, cols);
  const json = JSON.stringify(
    {
      command: result.command,
      exitCode: result.exitCode,
      cols: result.cols,
      lines: result.lines,
    },
    null,
    2,
  );

  if (out) {
    const path = resolve(out);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, json + "\n", "utf8");
    console.error(`Wrote ${path} (${result.lines.length} lines, exit ${result.exitCode})`);
  } else {
    process.stdout.write(json + "\n");
  }

  if (result.exitCode !== 0 && result.exitCode !== null) {
    process.exitCode = result.exitCode;
  }
}

const isDirect =
  process.argv[1]?.endsWith("capture.ts") ||
  process.argv[1]?.endsWith("choreo-capture") ||
  process.argv[1]?.includes("/capture.");

if (isDirect) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
