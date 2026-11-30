/**
 * Pure-JS GIF and PNG encoding. No ffmpeg, gifsicle, or vhs.
 * GIF frames share one palette so colors do not flicker between frames.
 */

import { GIFEncoder, quantize, applyPalette } from "gifenc/dist/gifenc.esm.js";
import { PNG } from "pngjs";

export interface RgbaFrame {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

const CHROME_H = 36;
const RADIUS = 12;
const CANVAS = [244, 245, 247, 255] as const;
const CHROME = [238, 240, 243, 255] as const;
const DOTS: Array<[number, number, number]> = [
  [255, 95, 87],
  [254, 188, 46],
  [40, 200, 64],
];

export function decodePng(buffer: Buffer): RgbaFrame {
  const png = PNG.sync.read(buffer);
  const data = new Uint8ClampedArray(png.data.length);
  data.set(png.data);
  return { width: png.width, height: png.height, data };
}

export function encodePng(frame: RgbaFrame): Buffer {
  const png = new PNG({ width: frame.width, height: frame.height });
  png.data.set(frame.data);
  return PNG.sync.write(png);
}

/** Window chrome above a cropped page shot, then a rounded outer mask. */
export function frameShot(shot: RgbaFrame): RgbaFrame {
  const width = shot.width;
  const height = shot.height + CHROME_H;
  const data = new Uint8ClampedArray(width * height * 4);
  fillRect(data, width, 0, 0, width, height, CANVAS);
  fillRect(data, width, 0, 0, width, CHROME_H, CHROME);
  for (let i = 0; i < DOTS.length; i++) {
    fillCircle(data, width, 18 + i * 18, 18, 5, [...DOTS[i]!, 255]);
  }
  blit(data, width, shot.data, shot.width, shot.height, 0, CHROME_H);
  roundMask(data, width, height, RADIUS, CANVAS);
  return { width, height, data };
}

/** Scale down with a box filter so antialiased text stays readable. */
export function fitWidth(frame: RgbaFrame, maxWidth: number): RgbaFrame {
  if (frame.width <= maxWidth) return frame;
  const scale = maxWidth / frame.width;
  const width = Math.max(1, Math.round(frame.width * scale));
  const height = Math.max(1, Math.round(frame.height * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  const xScale = frame.width / width;
  const yScale = frame.height / height;
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor(y * yScale);
    const y1 = Math.min(frame.height, Math.max(y0 + 1, Math.ceil((y + 1) * yScale)));
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor(x * xScale);
      const x1 = Math.min(frame.width, Math.max(x0 + 1, Math.ceil((x + 1) * xScale)));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let n = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const si = (sy * frame.width + sx) * 4;
          r += frame.data[si]!;
          g += frame.data[si + 1]!;
          b += frame.data[si + 2]!;
          a += frame.data[si + 3]!;
          n++;
        }
      }
      const di = (y * width + x) * 4;
      data[di] = Math.round(r / n);
      data[di + 1] = Math.round(g / n);
      data[di + 2] = Math.round(b / n);
      data[di + 3] = Math.round(a / n);
    }
  }
  return { width, height, data };
}

export function encodeGif(frames: RgbaFrame[], delayMs: number): Buffer {
  if (frames.length === 0) throw new Error("encodeGif needs at least one frame");
  const width = frames[0]!.width;
  const height = frames[0]!.height;
  for (const frame of frames) {
    if (frame.width !== width || frame.height !== height) {
      throw new Error("GIF frames must share one size");
    }
  }

  const sample = sampleRgba(frames, 80_000);
  const palette = quantize(sample, 256);
  const gif = GIFEncoder();
  const delay = Math.max(20, Math.round(delayMs / 10) * 10);
  frames.forEach((frame, index) => {
    const indexed = applyPalette(frame.data, palette, "rgb888");
    gif.writeFrame(indexed, width, height, {
      palette,
      delay,
      repeat: index === 0 ? 0 : undefined,
    });
  });
  gif.finish();
  return Buffer.from(gif.bytes());
}

function sampleRgba(frames: RgbaFrame[], maxPixels: number): Uint8Array {
  const picks = [...new Set([0, Math.floor(frames.length / 2), frames.length - 1])];
  const chosen = picks.map((i) => frames[i]!).filter(Boolean);
  const pixelsPer = Math.max(1, Math.floor(maxPixels / chosen.length));
  const chunks: Uint8Array[] = [];
  for (const frame of chosen) {
    const pixels = frame.width * frame.height;
    const stride = Math.max(1, Math.floor(pixels / pixelsPer));
    const buf = new Uint8Array(Math.ceil(pixels / stride) * 4);
    let di = 0;
    for (let p = 0; p < pixels && di + 4 <= buf.length; p += stride) {
      const si = p * 4;
      buf[di++] = frame.data[si]!;
      buf[di++] = frame.data[si + 1]!;
      buf[di++] = frame.data[si + 2]!;
      buf[di++] = frame.data[si + 3] ?? 255;
    }
    chunks.push(buf.subarray(0, di));
  }
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function fillRect(
  data: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: readonly [number, number, number, number],
) {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      const i = (yy * width + xx) * 4;
      data[i] = color[0];
      data[i + 1] = color[1];
      data[i + 2] = color[2];
      data[i + 3] = color[3];
    }
  }
}

function fillCircle(
  data: Uint8ClampedArray,
  width: number,
  cx: number,
  cy: number,
  r: number,
  color: number[],
) {
  const r2 = r * r;
  for (let y = Math.floor(cy - r); y <= cy + r; y++) {
    for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy > r2) continue;
      const i = (y * width + x) * 4;
      data[i] = color[0]!;
      data[i + 1] = color[1]!;
      data[i + 2] = color[2]!;
      data[i + 3] = color[3]!;
    }
  }
}

function blit(
  dest: Uint8ClampedArray,
  destW: number,
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dx: number,
  dy: number,
) {
  for (let y = 0; y < srcH; y++) {
    const si = y * srcW * 4;
    const di = ((dy + y) * destW + dx) * 4;
    dest.set(src.subarray(si, si + srcW * 4), di);
  }
}

function roundMask(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  color: readonly [number, number, number, number],
) {
  const r = Math.min(radius, Math.floor(width / 2), Math.floor(height / 2));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (insideRoundRect(x, y, width, height, r)) continue;
      const i = (y * width + x) * 4;
      data[i] = color[0];
      data[i + 1] = color[1];
      data[i + 2] = color[2];
      data[i + 3] = color[3];
    }
  }
}

function insideRoundRect(x: number, y: number, w: number, h: number, r: number): boolean {
  if (x >= r && x < w - r) return true;
  if (y >= r && y < h - r) return true;
  const cx = x < r ? r : w - r - 1;
  const cy = y < r ? r : h - r - 1;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}
