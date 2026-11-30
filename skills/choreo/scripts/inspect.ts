#!/usr/bin/env npx tsx
/**
 * Summarize a repository for README planning.
 *
 * Facts only: manifests, scripts, bins, route files, on-screen labels, CLI
 * subcommands found in bin sources, `.env.example` key names, and README headings.
 * Does not read `.env`, lockfiles, or build output.
 *
 * Usage:
 *   npx tsx skills/choreo/scripts/inspect.ts [dir] [-o out.json]
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

export interface InspectReport {
  root: string;
  packageManager: string | null;
  manifests: string[];
  name: string | null;
  description: string | null;
  kind: "web" | "cli" | "library" | "unknown";
  appDir: string | null;
  frameworks: string[];
  scripts: { name: string; command: string }[];
  bins: { name: string; path: string }[];
  routes: string[];
  surface: string[];
  cli: { source: string; commands: string[] }[];
  envKeys: { file: string; keys: string[] }[];
  readmeHeadings: { level: number; text: string }[];
}

const IGNORE_DIRS = new Set([
  "node_modules",
  "dist",
  "build",
  ".next",
  "out",
  ".git",
  "coverage",
  "target",
  "vendor",
  "__pycache__",
  ".capture",
]);

const FRAMEWORKS: Record<string, string> = {
  next: "next",
  react: "react",
  vue: "vue",
  svelte: "svelte",
  astro: "astro",
  express: "express",
  fastify: "fastify",
  hono: "hono",
  "@angular/core": "angular",
  "react-router": "react-router",
  "react-router-dom": "react-router",
};

const CLI_PATTERNS = [
  /\.command\(\s*['"]([a-zA-Z][\w:-]*)['"]/g,
  /\.add_parser\(\s*['"]([a-zA-Z][\w:-]*)['"]/g,
  /subcommand\(\s*['"]([a-zA-Z][\w:-]*)['"]/g,
];

export function inspect(root: string): InspectReport {
  const abs = resolve(root);
  const manifests = listManifests(abs);
  const project = loadProject(abs);
  const pkg = project.pkg;
  const deps = {
    ...(asRecord(pkg?.dependencies)),
    ...(asRecord(pkg?.devDependencies)),
  };
  const frameworks = Object.keys(deps)
    .map((name) => FRAMEWORKS[name])
    .filter((name): name is string => Boolean(name));
  const scripts = scriptsFrom(pkg);
  const bins = binsFrom(pkg);
  const routes = findRoutes(abs);
  const cli = cliFrom(abs, bins);
  const envKeys = envExamples(abs);
  const readmeHeadings = headings(abs);
  const kind = inferKind(frameworks, routes, bins, pkg);

  return {
    root: relative(process.cwd(), abs) || ".",
    packageManager: detectManager(abs, manifests),
    manifests,
    name: stringField(pkg, "name") ?? cargoName(abs) ?? pyName(abs),
    description: stringField(pkg, "description"),
    kind,
    appDir: project.appDir,
    frameworks: [...new Set(frameworks)],
    scripts,
    bins,
    routes,
    surface: surfaceLabels(abs),
    cli,
    envKeys,
    readmeHeadings,
  };
}

function listManifests(root: string): string[] {
  const names = [
    "package.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "bun.lock",
    "package-lock.json",
    "Cargo.toml",
    "pyproject.toml",
    "go.mod",
    "Gemfile",
  ];
  return names.filter((name) => existsSync(join(root, name)) && !name.endsWith(".lock") && name !== "pnpm-lock.yaml" && name !== "yarn.lock" && name !== "package-lock.json" && name !== "bun.lock");
}

function detectManager(root: string, manifests: string[]): string | null {
  if (existsSync(join(root, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(join(root, "yarn.lock"))) return "yarn";
  if (existsSync(join(root, "bun.lock")) || existsSync(join(root, "bun.lockb"))) return "bun";
  if (existsSync(join(root, "package-lock.json")) || manifests.includes("package.json")) return "npm";
  if (manifests.includes("Cargo.toml")) return "cargo";
  if (existsSync(join(root, "uv.lock"))) return "uv";
  if (manifests.includes("pyproject.toml")) return "python";
  if (manifests.includes("go.mod")) return "go";
  if (manifests.includes("Gemfile")) return "bundler";
  return null;
}

function scriptsFrom(pkg: Record<string, unknown> | null): { name: string; command: string }[] {
  const scripts = asRecord(pkg?.scripts);
  return Object.entries(scripts)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string")
    .map(([name, command]) => ({ name, command: redact(command) }));
}

function binsFrom(pkg: Record<string, unknown> | null): { name: string; path: string }[] {
  const bin = pkg?.bin;
  if (typeof bin === "string") {
    const name = stringField(pkg, "name") ?? "bin";
    return [{ name, path: bin }];
  }
  const record = asRecord(bin);
  return Object.entries(record)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string")
    .map(([name, path]) => ({ name, path }));
}

function findRoutes(root: string): string[] {
  const found: string[] = [];
  walk(root, root, 0, (rel) => {
    if (isRoute(rel)) found.push(rel);
  });
  return found.sort();
}

function isRoute(rel: string): boolean {
  const path = rel.replace(/\\/g, "/");
  if (/(?:^|\/)app\/(?:.*\/)?(?:page|route)\.(tsx|jsx|ts|js)$/.test(path)) return true;
  if (/(?:^|\/)pages\/.+\.(tsx|jsx|ts|js)$/.test(path) && !/\/_(app|document|error)\./.test(path)) return true;
  if (/(?:^|\/)routes\/.+\.(tsx|jsx|ts|js|py|go|rs)$/.test(path)) return true;
  return false;
}

const WEB_DEPS = new Set(["next", "react", "vue", "svelte", "astro", "@angular/core", "react-router", "react-router-dom"]);

function loadProject(root: string): { pkg: Record<string, unknown> | null; appDir: string | null } {
  const rootPkg = readJson(join(root, "package.json"));
  if (rootPkg && isWebPkg(rootPkg)) return { pkg: rootPkg, appDir: null };
  const nested = findNestedWebPackage(root);
  if (nested) return nested;
  return { pkg: rootPkg, appDir: null };
}

function findNestedWebPackage(root: string): { pkg: Record<string, unknown>; appDir: string } | null {
  let found: { pkg: Record<string, unknown>; appDir: string } | null = null;
  walk(root, root, 0, (rel) => {
    if (found) return;
    const path = rel.replace(/\\/g, "/");
    if (!path.endsWith("package.json")) return;
    if (path.split("/").length > 3) return;
    const pkg = readJson(join(root, rel));
    if (!pkg || !isWebPkg(pkg)) return;
    const appDir = dirname(path);
    if (!appDir || appDir === ".") return;
    found = { pkg, appDir };
  });
  return found;
}

function isWebPkg(pkg: Record<string, unknown>): boolean {
  const deps = { ...asRecord(pkg.dependencies), ...asRecord(pkg.devDependencies) };
  return Object.keys(deps).some((name) => WEB_DEPS.has(name));
}

function surfaceLabels(root: string): string[] {
  const labels = new Set<string>();
  walk(root, root, 0, (rel) => {
    if (!/\.(tsx|jsx|vue|svelte|html)$/.test(rel)) return;
    const file = join(root, rel);
    let text = "";
    try {
      if (statSync(file).size > 200_000) return;
      text = readFileSync(file, "utf8");
    } catch {
      return;
    }
    for (const pattern of SURFACE_PATTERNS) {
      pattern.lastIndex = 0;
      for (const match of text.matchAll(pattern)) {
        for (let i = 1; i < match.length; i++) {
          const label = cleanLabel(match[i] ?? "");
          if (label) labels.add(label);
        }
      }
    }
  });
  const multi = [...labels].filter((text) => text.includes(" ")).sort((a, b) => a.localeCompare(b));
  const single = [...labels]
    .filter((text) => !text.includes(" ") && text.length <= 16 && /[a-z]/.test(text))
    .sort((a, b) => a.localeCompare(b));
  return [...multi.slice(0, 120), ...single.slice(0, 40)].sort((a, b) => a.localeCompare(b));
}

const SURFACE_PATTERNS = [
  />([^<>{}\n]{2,60})</g,
  /\/>\s*([A-Za-z][^<>\n]{1,40})/g,
  /^\s*([A-Z][^<>{}\n]{2,40})\s*$/gm,
  /aria-label=["']([^"']{2,60})["']/g,
  /\btitle=["']([^"']{2,60})["']/g,
  /placeholder=["']([^"']{2,80})["']/g,
  /\?\s*"([^"\n]{2,80})"\s*:\s*"([^"\n]{2,80})"/g,
  /\?\s*'([^'\n]{2,80})'\s*:\s*'([^'\n]{2,80})'/g,
  /\blabel=["']([^"']{2,40})["']/g,
];

function cleanLabel(raw: string): string | null {
  const text = raw.replace(/\s+/g, " ").trim();
  if (text.length < 3 || text.length > 80) return null;
  if (/[{}=;]|=>|function |import |const |className|[/\\]/.test(text)) return null;
  if (/[,]$/.test(text)) return null;
  if (/^[A-Z][a-z]+(?:[A-Z][a-z]+)+$/.test(text)) return null;
  if (/\b(?:bg|text|hover|border|px|py|w|h|flex|grid|rounded|shadow)-/.test(text)) return null;
  if (!/[A-Za-z]/.test(text)) return null;
  if (!text.includes(" ") && !/^[A-Z0-9]/.test(text)) return null;
  return text;
}

function cliFrom(root: string, bins: { name: string; path: string }[]): InspectReport["cli"] {
  const out: InspectReport["cli"] = [];
  for (const bin of bins) {
    const file = join(root, bin.path);
    if (!existsSync(file)) continue;
    let text = "";
    try {
      if (statSync(file).size > 100_000) continue;
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const commands = new Set<string>();
    for (const pattern of CLI_PATTERNS) {
      pattern.lastIndex = 0;
      for (const match of text.matchAll(pattern)) {
        if (match[1]) commands.add(match[1]);
      }
    }
    if (commands.size > 0) out.push({ source: bin.path, commands: [...commands].sort() });
  }
  return out;
}

function envExamples(root: string): { file: string; keys: string[] }[] {
  const names = [".env.example", ".env.sample", ".env.template", "env.example"];
  const out: { file: string; keys: string[] }[] = [];
  for (const name of names) {
    const file = join(root, name);
    if (!existsSync(file)) continue;
    const keys = new Set<string>();
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(trimmed);
      if (match?.[1]) keys.add(match[1]);
    }
    out.push({ file: name, keys: [...keys].sort() });
  }
  return out;
}

function headings(root: string): { level: number; text: string }[] {
  const file = ["README.md", "README.markdown", "Readme.md"].map((name) => join(root, name)).find((path) => existsSync(path));
  if (!file) return [];
  const out: { level: number; text: string }[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const match = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (!match?.[1] || !match[2]) continue;
    const text = match[2].replace(/\[(.*?)\]\([^)]*\)/g, "$1").trim();
    if (!text || text.length > 80) continue;
    out.push({ level: match[1].length, text });
  }
  return out;
}

function inferKind(
  frameworks: string[],
  routes: string[],
  bins: { name: string; path: string }[],
  pkg: Record<string, unknown> | null,
): InspectReport["kind"] {
  const web = new Set(["next", "react", "vue", "svelte", "astro", "angular", "react-router"]);
  if (routes.length > 0 || frameworks.some((name) => web.has(name))) return "web";
  if (bins.length > 0) return "cli";
  if (pkg && (typeof pkg.main === "string" || typeof pkg.exports === "object")) return "library";
  return "unknown";
}

function walk(root: string, dir: string, depth: number, visit: (rel: string) => void) {
  if (depth > 6) return;
  let entries: { name: string; isDirectory: () => boolean; isSymbolicLink: () => boolean }[] = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (IGNORE_DIRS.has(entry.name)) continue;
      walk(root, join(dir, entry.name), depth + 1, visit);
      continue;
    }
    visit(relative(root, join(dir, entry.name)));
  }
}

function readJson(file: string): Record<string, unknown> | null {
  if (!existsSync(file)) return null;
  try {
    const value = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function stringField(pkg: Record<string, unknown> | null, key: string): string | null {
  const value = pkg?.[key];
  return typeof value === "string" && value.trim() ? value : null;
}

function cargoName(root: string): string | null {
  const file = join(root, "Cargo.toml");
  if (!existsSync(file)) return null;
  const match = /\[package\][\s\S]*?^name\s*=\s*"([^"]+)"/m.exec(readFileSync(file, "utf8"));
  return match?.[1] ?? null;
}

function pyName(root: string): string | null {
  const file = join(root, "pyproject.toml");
  if (!existsSync(file)) return null;
  const match = /\[project\][\s\S]*?^name\s*=\s*"([^"]+)"/m.exec(readFileSync(file, "utf8"));
  return match?.[1] ?? null;
}

function redact(command: string): string {
  return command.replace(
    /\b([A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|API[_-]?KEY|AUTH)[A-Z0-9_]*)\s*=\s*\S+/gi,
    "$1=***",
  );
}

function parseArgs(argv: string[]) {
  let dir = process.cwd();
  let out = "";
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "-o" || arg === "--out") out = resolve(argv[++i] ?? "");
    else if (arg === "-h" || arg === "--help") {
      console.error("Usage: inspect.ts [dir] [-o out.json]");
      process.exit(0);
    } else if (!arg.startsWith("-")) dir = resolve(arg);
    else throw new Error(`Unknown flag: ${arg}`);
  }
  return { dir, out };
}

function main() {
  const { dir, out } = parseArgs(process.argv.slice(2));
  const report = inspect(dir);
  const json = JSON.stringify(report, null, 2) + "\n";
  if (out) {
    writeOut(out, json);
    console.error(`Wrote ${out}`);
  } else {
    process.stdout.write(json);
  }
}

function writeOut(file: string, json: string) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, json);
}

const isDirect = process.argv[1]?.endsWith("inspect.ts") || process.argv[1]?.includes("/inspect.");
if (isDirect) {
  try {
    main();
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
