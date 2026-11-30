---
name: choreo
description: >-
  Build choreographed multi-panel terminal storyboards as GitHub-native animated
  SVGs with automatic dark/light mode. Use when the user wants a README demo
  animation, terminal storyboard, animated SVG for GitHub, choreo.json, or to
  showcase a CLI workflow without GIFs or video.
---

# Choreo

Turn a real CLI cause-and-effect story into a looping animated SVG that plays
inline in GitHub READMEs (no GIF grain, no video controls, Retina-sharp).

## When to use

- README hero that shows a multi-step terminal workflow
- “Here’s how this CLI works” demos for OSS launches
- Replacing heavy GIF/MP4 captures with a tiny SVG

## Workflow

Copy this checklist and track progress:

```
Choreo progress:
- [ ] 1. Pick the story (2–3 panels, cause → effect)
- [ ] 2. Capture real command output
- [ ] 3. Curate choreo.json (trim noise, keep ANSI meaning)
- [ ] 4. Compile SVG
- [ ] 5. Embed in README and verify size
```

### 1. Pick the story

Design **2–3 panels** with a clear causal chain. Good patterns:

| Layout | Use when |
|--------|----------|
| `split-horizontal` | A → B (client → server, before → after) |
| `split-vertical` | Same, taller terminals |
| `bento-3` | Setup → run → result |
| `single` | One rich session only |

Rules of thumb:

- ≤ 8–10 output lines per panel (GitHub README ~890px wide)
- Prefer real flags/output over invented text
- Each panel needs a short `title` and optional `step` (`"1"`, `"2"`, …)

### 2. Capture real output

From the repo root (where `package.json` for choreo lives):

```bash
npm run capture -- --out .capture/panel-1.json -- <your-command> [args...]
```

Options:

- `--cwd <dir>` — run inside another directory
- `--cols N` — terminal width (default 72)
- `--out file.json` — write capture JSON (otherwise stdout)

The capture script forces color, sanitizes `$HOME` → `~`, redacts common
secret env assignments, and parses ANSI into `tokens`.

Merge useful fields into your storyboard:

- `command` → panel `command`
- `lines` → panel `lines`

### 3. Curate `choreo.json`

Create a storyboard file (see [schema.md](schema.md) for the full shape).

Minimal example:

```json
{
  "layout": "split-horizontal",
  "loopSeconds": 10,
  "holdSeconds": 2.5,
  "panels": [
    {
      "id": "build",
      "step": "1",
      "title": "Build",
      "prompt": "~/app $ ",
      "command": "npm run build",
      "lines": [
        { "tokens": [{ "text": "✓ compiled successfully", "color": "green" }] }
      ]
    },
    {
      "id": "serve",
      "step": "2",
      "title": "Serve",
      "prompt": "~/app $ ",
      "command": "npm start",
      "connectFrom": "build",
      "lines": [
        { "tokens": [{ "text": "Listening on :3000", "color": "cyan" }] }
      ]
    }
  ]
}
```

Curating tips:

- Drop noisy timestamps, spinners, and progress bars
- Keep meaningful green/red/cyan tokens
- Set `connectFrom` on panel N to panel N−1’s `id` to draw a pulse beam
- Tune `loopSeconds` (8–14) and `holdSeconds` (2–3) so typing stays readable

### 4. Compile

```bash
npm run compile -- path/to/choreo.json -o assets/choreo.svg
```

Or the example hero:

```bash
npm run build:example
```

Output is a **standalone SVG**: no `<script>`, no external fonts, dark/light via
`prefers-color-scheme`. Safe for GitHub `<img>` tags.

### 5. Embed

```markdown
<p align="center">
  <img src="./examples/choreo-hero.svg" width="100%" alt="Choreo animated terminal storyboard" />
</p>
```

Target **&lt; ~100 KB**. If larger, shorten lines or reduce panel count.

## Agent rules

1. **Never invent CLI output** when capture is possible — run `capture.ts`.
2. Prefer **cause → effect** across panels over one giant dump.
3. After compile, report file path + size + loop duration.
4. Do not add MP4/GIF pipelines unless the user asks (v1 is SVG-only).

## Scripts

| Script | Purpose |
|--------|---------|
| [scripts/capture.ts](scripts/capture.ts) | Run a real command → structured ANSI JSON |
| [scripts/compile.ts](scripts/compile.ts) | `choreo.json` → animated SVG |

## Reference

- Full JSON schema & layout notes: [schema.md](schema.md)
