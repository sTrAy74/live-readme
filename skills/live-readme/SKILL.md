---
name: live-readme
description: >-
  Turn a repository into a GitHub README whose features are shown by real runs:
  animated terminal or code SVGs, cursor-polished feature GIFs, and commands
  checked against the manifest. Use when the user says /live-readme, asks for a
  README, a feature GIF, an animated SVG demo, or to refresh README visuals.
---

# live-readme

Build a README a stranger can understand in one pass. Every feature visual comes from a real run. Do not invent command output, UI, metrics, or badges.

Two modes:

- **Full README** (default). Inspect, capture, write the page.
- **Asset-only.** One GIF, SVG, or PNG plus an embed snippet. Do not edit `README.md` unless the user asked to embed it.

Do not commit, push, or open a PR unless the user asks.

## Scripts

Engine directory: `scripts/` next to this file. In this repository that path is `skills/choreo/scripts/` (linked from here).

Run them with this repo's `tsx`. Do not `npm install` in the target project. `cwd` is the target repo.

```bash
npx tsx <engine>/inspect.ts [target] [-o .github/assets/inspect.json]
npx tsx <engine>/capture.ts --cwd <target> --out .github/assets/<id>.capture.json -- <command>
npx tsx <engine>/compile.ts <storyboard.json> -o .github/assets/<id>.svg
npx tsx <engine>/capture-ui.ts <gif.json> -o .github/assets/<id>.gif [--url http://127.0.0.1:PORT]
```

`compile.ts` writes `<id>-light.svg` and `<id>-dark.svg`, not a single CSS file. `capture-ui.ts` also writes a poster PNG. There is no ffmpeg step.

## Workflow

```
- [ ] 1. Inspect
- [ ] 2. Choose visuals
- [ ] 3. Capture for real
- [ ] 4. Write or upgrade the README
- [ ] 5. Check the files
- [ ] 6. Write .github/live-readme.json
- [ ] 7. Show the diff and stop
```

### 1. Inspect

Run `inspect.ts` on the target. Then state, in the reply before editing:

- Audience
- One-sentence value (plain language, from the repo)
- The 2–4 features worth showing

Use the report's `kind`, `scripts`, `bins`, `routes`, `frameworks`, `envKeys`, and `readmeHeadings`. Read the code those entries point at. Skip `.env`, lockfiles, `dist/`, and credential files.

### 2. Choose visuals

| What you are showing | File |
| --- | --- |
| Interactive UI | 3–6s GIF |
| CLI flow, or snippet plus real output | Animated SVG |
| A still screen where motion adds nothing | Framed PNG (`capture-ui.ts` poster, or a one-frame capture) |

Hero: SVG for a CLI or library, GIF or PNG for a UI. At most four feature visuals. Read [references/grounding.md](references/grounding.md) before writing copy.

### 3. Capture

**CLI.** Run `capture.ts` on the real command. Curate the tokens into a storyboard (`type` omitted or `"terminal"`). Compile. Do not type output the command did not print.

**Code.** `type: "code"`, `lang`, `code` copied from the repo, optional `focus` (1-based). Pair it with a terminal panel only when you also captured the command that runs that snippet. Schema: [../choreo/schema.md](../choreo/schema.md).

**UI.** Write a capture spec (`url` or `file`, `crop.selector`, `steps`). Steps: `goto`, `move`, `click`, `type`, `hover`, `wait`, `scroll`. Try the project's dev script. If auth, a database, or missing env blocks the page, ask once for a localhost URL or demo credentials and pass `--url`. If it still will not open, stop. Do not draw a fake UI.

### 4. Write the README

Full mode follows [references/readme-shape.md](references/readme-shape.md). If `README.md` exists, keep accurate license, badges, links, and maintainer caveats. Embed with [references/github-embed.md](references/github-embed.md).

Asset-only mode stops after the files and a snippet the user can paste.

### 5. Check

- SVG: parses as XML, no `<style>`, no `@keyframes`, no `<script`, each file under 200 KB.
- GIF: starts with `GIF89a`, under 2 MB (hard stop 5 MB), about 3–6 seconds.
- Preview both themes around 890px wide. Alt text describes the action.
- Paths in the README are relative and exist.
- Quickstart commands match `inspect` scripts or bins.

### 6. Manifest

Write `.github/live-readme.json` so a later refresh can re-run the same specs. Shape and example: [references/github-embed.md](references/github-embed.md). Keep the storyboard and GIF specs in `.github/assets/`.

### 7. Stop

Show the diff and the asset paths. One sentence on what a stranger now sees. Do not commit unless asked.

Refresh with `npx tsx <engine>/refresh.ts` from the target repo. It recompiles every `svg` item and re-records every `gif` item in `.github/live-readme.json`.
