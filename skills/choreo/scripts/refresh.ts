#!/usr/bin/env npx tsx
/**
 * Rebuild README assets from .github/live-readme.json.
 *
 * SVG items are compiled. GIF items are re-recorded. Paths in the manifest
 * are relative to the target repo (the current working directory).
 *
 * Usage:
 *   npx tsx skills/choreo/scripts/refresh.ts [.github/live-readme.json]
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

interface Item {
  id: string;
  kind: "svg" | "gif" | "png";
  storyboard?: string;
  spec?: string;
}

interface Manifest {
  version: number;
  assetsDir: string;
  items: Item[];
}

const engine = dirname(fileURLToPath(import.meta.url));
const repo = resolve(engine, "../../..");
const tsx = join(repo, "node_modules/.bin/tsx");

function main() {
  if (!existsSync(tsx)) {
    console.error(`tsx not found at ${tsx}. Install dependencies in the live-readme checkout first.`);
    process.exit(1);
  }
  const root = process.cwd();
  const manifestPath = resolve(root, process.argv[2] ?? ".github/live-readme.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest;
  if (!manifest.assetsDir || !manifest.items?.length) {
    throw new Error("manifest needs assetsDir and items");
  }
  const assets = resolve(root, manifest.assetsDir);

  for (const item of manifest.items) {
    if (item.kind === "svg") {
      if (!item.storyboard) throw new Error(`${item.id} needs storyboard`);
      run(tsx, [join(engine, "compile.ts"), resolve(root, item.storyboard), "-o", join(assets, `${item.id}.svg`)]);
      continue;
    }
    if (item.kind === "gif") {
      if (!item.spec) throw new Error(`${item.id} needs spec`);
      run(tsx, [join(engine, "capture-ui.ts"), resolve(root, item.spec), "-o", join(assets, `${item.id}.gif`)]);
      continue;
    }
    throw new Error(`${item.id}: kind "${item.kind}" is not rebuilt by refresh. GIF captures also write a poster PNG.`);
  }
}

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { cwd: process.cwd(), stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const isDirect = process.argv[1]?.endsWith("refresh.ts") || process.argv[1]?.includes("/refresh.");
if (isDirect) {
  try {
    main();
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
