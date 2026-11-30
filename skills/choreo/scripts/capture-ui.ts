#!/usr/bin/env npx tsx
/**
 * Record a short feature GIF from a real page.
 *
 * Playwright drives the steps. A DOM cursor and click ripple are drawn into
 * the page so the GIF shows the pointer (headless Chromium has no OS cursor).
 * Frames are cropped, framed, and encoded with gifenc. No ffmpeg.
 *
 * Usage:
 *   npx tsx skills/choreo/scripts/capture-ui.ts <capture.json> [-o out.gif] [--url http://127.0.0.1:3000]
 *
 * If the page cannot be opened, the script stops and asks for a reachable URL.
 * It does not invent screenshots.
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Locator, type Page } from "playwright";
import { decodePng, encodeGif, encodePng, fitWidth, frameShot, type RgbaFrame } from "./encode-gif.js";

type Step =
  | { type: "goto"; url?: string }
  | { type: "move"; selector: string; ms?: number }
  | { type: "click"; selector: string; ms?: number }
  | { type: "hover"; selector: string; ms?: number }
  | { type: "type"; selector: string; text: string; ms?: number }
  | { type: "wait"; ms: number }
  | { type: "scroll"; selector?: string; dy?: number; ms?: number };

interface CaptureSpec {
  url?: string;
  file?: string;
  viewport?: { width: number; height: number };
  deviceScaleFactor?: number;
  fps?: number;
  maxWidth?: number;
  crop: { selector: string; pad?: number };
  steps: Step[];
}

interface Point {
  x: number;
  y: number;
}

interface Frame {
  width: number;
  height: number;
}

interface Clip extends Frame {
  x: number;
  y: number;
}

const FRAME_MS_DEFAULT = 1000 / 12;
const MAX_SECONDS = 6;
const HARD_BYTES = 5 * 1024 * 1024;
const TARGET_BYTES = 2 * 1024 * 1024;

const OVERLAY = `
<div id="lr-cursor" style="position:fixed;left:24px;top:24px;width:18px;height:18px;z-index:2147483647;pointer-events:none;filter:drop-shadow(0 1px 1px rgba(0,0,0,.4))">
  <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg">
    <path d="M2 1 L2 15 L6.2 11.2 L9.2 17 L11.4 16 L8.4 10.2 L14 10 Z" fill="#ffffff" stroke="#1f2328" stroke-width="1.2"/>
  </svg>
</div>
<div id="lr-ripple" style="position:fixed;width:10px;height:10px;margin-left:-5px;margin-top:-5px;border:2px solid #0969da;border-radius:999px;z-index:2147483646;pointer-events:none;opacity:0"></div>
`;

async function main() {
  const { specPath, outPath, urlOverride } = parseArgs(process.argv.slice(2));
  const spec = JSON.parse(readFileSync(specPath, "utf8")) as CaptureSpec;
  if (!spec.crop?.selector) throw new Error("capture spec needs crop.selector");
  if (!spec.steps?.length) throw new Error("capture spec needs at least one step");

  const fps = spec.fps ?? 12;
  const frameMs = 1000 / fps;
  const viewport = spec.viewport ?? { width: 1040, height: 720 };
  const startUrl = urlOverride || spec.url || (spec.file ? pathToFileURL(resolve(spec.file)).href : "");
  if (!startUrl) throw new Error("capture spec needs url or file, or pass --url");

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: spec.deviceScaleFactor ?? 2,
  });
  await page.addInitScript((html) => {
    const mount = () => {
      if (document.getElementById("lr-cursor")) return;
      const wrap = document.createElement("div");
      wrap.innerHTML = html;
      document.documentElement.append(wrap);
    };
    if (document.documentElement) mount();
    document.addEventListener("DOMContentLoaded", mount);
  }, OVERLAY);

  try {
    await openPage(page, startUrl);
    await page.addStyleTag({
      content: "nextjs-portal{display:none!important}",
    });
  } catch (err) {
    await browser.close();
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Could not open ${startUrl}.`);
    console.error(message);
    console.error("Start the app, then re-run with --url http://127.0.0.1:PORT. This script will not invent a screenshot.");
    process.exit(1);
  }

  await ensureOverlay(page);
  const pad = spec.crop.pad ?? 16;
  let frame: Frame;
  let clip: Clip;
  try {
    frame = await fitFrame(page, spec.crop.selector, pad, viewport);
    clip = await cropBox(page, spec.crop.selector, pad, frame);
  } catch (err) {
    await browser.close();
    throw err;
  }
  let cursor = { x: clip.x + 28, y: clip.y + 28 };
  const shots: RgbaFrame[] = [];

  const push = async (point: Point, ripple?: { x: number; y: number; size: number; opacity: number }) => {
    cursor = point;
    await placeCursor(page, point, ripple);
    await page.mouse.move(point.x, point.y);
    const png = await page.screenshot({
      type: "png",
      clip,
      animations: "disabled",
    });
    const framed = frameShot(decodePng(png));
    shots.push(fitWidth(framed, spec.maxWidth ?? 960));
  };

  await push(cursor);

  for (const step of spec.steps) {
    if (step.type === "goto") {
      await openPage(page, step.url || startUrl);
      await ensureOverlay(page);
      await push(cursor);
      continue;
    }
    if (step.type === "wait") {
      await hold(push, cursor, step.ms, frameMs);
      continue;
    }
    if (step.type === "scroll") {
      const dy = step.dy ?? 240;
      const ms = step.ms ?? 400;
      const frames = framesFor(ms, frameMs);
      for (let i = 1; i <= frames; i++) {
        await page.mouse.wheel(0, dy / frames);
        await push(cursor);
      }
      continue;
    }

    const target = await centerOf(page, step.selector, frame);
    const travel = step.ms ?? Math.min(700, Math.max(280, distance(cursor, target) * 1.4));
    await glide(push, cursor, target, travel, frameMs);

    if (step.type === "hover" || step.type === "move") {
      if (step.type === "hover") await page.locator(step.selector).hover();
      await push(target);
      continue;
    }
    if (step.type === "click") {
      await ripple(push, target, frameMs);
      await page.locator(step.selector).click({ force: true });
      await hold(push, target, 360, frameMs);
      continue;
    }
    if (step.type === "type") {
      await page.locator(step.selector).click({ force: true });
      const per = step.ms ?? 70;
      for (const ch of step.text) {
        await page.keyboard.type(ch);
        await hold(push, target, per, frameMs);
      }
    }
  }

  await browser.close();

  const seconds = (shots.length * frameMs) / 1000;
  if (seconds > MAX_SECONDS + 0.25) {
    throw new Error(
      `Recording is ${seconds.toFixed(1)}s. Keep feature GIFs to ${MAX_SECONDS}s by shortening the steps.`,
    );
  }

  const gif = encodeGif(shots, frameMs);
  if (gif.byteLength > HARD_BYTES) {
    throw new Error(
      `GIF is ${(gif.byteLength / 1024 / 1024).toFixed(1)} MB. Shorten the story before lowering quality. Hard stop is 5 MB.`,
    );
  }

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, gif);
  const poster = outPath.replace(/\.gif$/i, ".png");
  writeFileSync(poster, encodePng(shots[shots.length - 1]!));
  const kb = (gif.byteLength / 1024).toFixed(1);
  console.error(
    `Wrote ${outPath} (${kb} KB, ${shots.length} frames, ${shots[0]!.width}x${shots[0]!.height}, ${seconds.toFixed(1)}s) and ${poster}`,
  );
  if (gif.byteLength > TARGET_BYTES) {
    console.error("Over the 2 MB target. Shorten the steps or crop tighter.");
  }
}

async function openPage(page: Page, url: string) {
  const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15_000 });
  if (response && response.status() >= 400 && !url.startsWith("file:")) {
    throw new Error(`Page returned HTTP ${response.status()}`);
  }
}

async function ensureOverlay(page: Page) {
  await page.evaluate((html) => {
    if (document.getElementById("lr-cursor")) return;
    const wrap = document.createElement("div");
    wrap.innerHTML = html;
    document.documentElement.append(wrap);
  }, OVERLAY);
}

async function placeCursor(
  page: Page,
  point: Point,
  ripple?: { x: number; y: number; size: number; opacity: number },
) {
  await page.evaluate(
    ({ point: p, ripple: r }) => {
      const cursor = document.getElementById("lr-cursor");
      if (cursor) {
        cursor.style.left = `${p.x}px`;
        cursor.style.top = `${p.y}px`;
      }
      const ring = document.getElementById("lr-ripple");
      if (!ring) return;
      if (!r) {
        ring.style.opacity = "0";
        return;
      }
      ring.style.opacity = String(r.opacity);
      ring.style.left = `${r.x}px`;
      ring.style.top = `${r.y}px`;
      ring.style.width = `${r.size}px`;
      ring.style.height = `${r.size}px`;
      ring.style.marginLeft = `${-r.size / 2}px`;
      ring.style.marginTop = `${-r.size / 2}px`;
    },
    { point, ripple },
  );
}

const MAX_FRAME = { width: 1280, height: 1100 };

async function fitFrame(
  page: Page,
  selector: string,
  pad: number,
  viewport: { width: number; height: number },
): Promise<Frame> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`crop selector not found: ${selector}`);
  const needW = Math.ceil(box.x + box.width + pad);
  const needH = Math.ceil(box.y + box.height + pad);
  if (needW > MAX_FRAME.width || needH > MAX_FRAME.height) {
    throw new Error(
      `Crop "${selector}" is ${Math.ceil(box.width)}×${Math.ceil(box.height)} and does not fit in ${MAX_FRAME.width}×${MAX_FRAME.height}. Point crop.selector at the heading and the control this GIF demonstrates. Do not crop the whole page, and do not ship a slice that cuts the heading off.`,
    );
  }
  const width = Math.max(viewport.width, Math.min(needW, MAX_FRAME.width));
  const height = Math.max(viewport.height, Math.min(needH, MAX_FRAME.height));
  if (width !== viewport.width || height !== viewport.height) {
    await page.setViewportSize({ width, height });
  }
  return { width, height };
}

async function cropBox(
  page: Page,
  selector: string,
  pad: number,
  viewport: { width: number; height: number },
) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`crop selector not found: ${selector}`);
  const x = Math.max(0, Math.floor(box.x - pad));
  const y = Math.max(0, Math.floor(box.y - pad));
  const right = Math.ceil(box.x + box.width + pad);
  const bottom = Math.ceil(box.y + box.height + pad);
  if (x >= viewport.width - 2 || y >= viewport.height - 2 || right > viewport.width || bottom > viewport.height) {
    throw new Error(
      `Crop "${selector}" runs past the ${viewport.width}×${viewport.height} frame. Point crop.selector at the heading and the control this GIF demonstrates. Do not ship a slice that cuts the heading off.`,
    );
  }
  return { x, y, width: right - x, height: bottom - y };
}

async function centerOf(page: Page, selector: string, frame: Frame): Promise<Point> {
  const locator: Locator = page.locator(selector);
  const box = await locator.boundingBox();
  if (!box) throw new Error(`selector not found: ${selector}`);
  const point = {
    x: box.x + box.width / 2,
    y: box.y + Math.min(box.height / 2, 28),
  };
  if (point.x < 0 || point.y < 0 || point.x > frame.width || point.y > frame.height) {
    throw new Error(
      `"${selector}" sits outside the ${frame.width}×${frame.height} frame. Include it in the crop. Scrolling during the recording moves the feature out of the picture.`,
    );
  }
  return point;
}

async function glide(
  push: (point: Point) => Promise<void>,
  from: Point,
  to: Point,
  ms: number,
  frameMs: number,
) {
  const frames = framesFor(ms, frameMs);
  for (let i = 1; i <= frames; i++) {
    const t = i / frames;
    await push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
  }
}

async function ripple(push: (point: Point, ripple: { x: number; y: number; size: number; opacity: number }) => Promise<void>, at: Point, frameMs: number) {
  const frames = framesFor(280, frameMs);
  for (let i = 1; i <= frames; i++) {
    const t = i / frames;
    await push(at, { x: at.x, y: at.y, size: 8 + t * 28, opacity: 0.85 * (1 - t) });
  }
}

async function hold(push: (point: Point) => Promise<void>, at: Point, ms: number, frameMs: number) {
  const frames = framesFor(ms, frameMs);
  for (let i = 0; i < frames; i++) await push(at);
}

function framesFor(ms: number, frameMs: number): number {
  return Math.max(1, Math.round(ms / frameMs));
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function parseArgs(argv: string[]) {
  let specPath = "";
  let outPath = "";
  let urlOverride = "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "-o" || a === "--out") outPath = resolve(argv[++i] ?? "");
    else if (a === "--url") urlOverride = argv[++i] ?? "";
    else if (a === "-h" || a === "--help") {
      console.error("Usage: capture-ui.ts <capture.json> [-o out.gif] [--url http://127.0.0.1:PORT]");
      process.exit(0);
    } else if (!a.startsWith("-")) specPath = resolve(a);
    else throw new Error(`Unknown flag: ${a}`);
  }
  if (!specPath) throw new Error("Usage: capture-ui.ts <capture.json> [-o out.gif]");
  if (!outPath) outPath = specPath.replace(/\.json$/i, ".gif");
  return { specPath, outPath, urlOverride };
}

const isDirect = process.argv[1]?.endsWith("capture-ui.ts") || process.argv[1]?.includes("/capture-ui.");
if (isDirect) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
