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

- **Full README** (default). Scan the repo, capture, write the page.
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
- [ ] 1. Scan the repo
- [ ] 2. Choose visuals
- [ ] 3. Capture for real
- [ ] 4. Write or upgrade the README
- [ ] 5. Check the files
- [ ] 6. Write .github/live-readme.json
- [ ] 7. Show the diff and stop
```

### 1. Scan the repo

Do this before a capture spec, a GIF, or any edit to the README. The scan is how you learn what the project is.

Run `inspect.ts` on the target. Treat the report as an index, then read the code it points at until you can explain the project to a stranger:

- `appDir` is where the app lives. Start there, not at the repo root, when it is set.
- For `kind: web`, read the page component and every component it renders.
- For a CLI or library, read the bin or the exported entry and the README's opening.
- `surface` is the words on the screen. `routes` are files. Neither one is the project summary.

Skip `.env`, lockfiles, `dist/`, and credential files.

State, in the reply, before you choose a visual:

- What it is, in one plain sentence
- Who it is for
- The path a person actually walks, named with the words on the screen

A feature is a step on that path. It is not a route path, a prompt constant, or a script name. Pick 2–4 of those steps for a picture only after the path is written down.

### 2. Choose visuals

| What you are showing | File |
| --- | --- |
| A click or change the reader has to see move | 3–6s GIF, cropped to that heading and that control |
| A UI screen the reader has to read | Framed PNG (`capture-ui.ts` writes one beside the GIF) |
| CLI flow, or a snippet the reader would copy, plus real output | Animated SVG |

Hero: SVG for a CLI or library. For a UI, a framed PNG of the heading and the first control. A GIF is the hero only when the motion is the point. At most four visuals. The copy still walks the whole path. A screen you could not record is one sentence in that path, not the first line of the page, and not a source listing or a route table. Read [references/grounding.md](references/grounding.md) before writing copy.

### 3. Capture

**CLI.** Run `capture.ts` on the real command, including the try command in the quickstart. Curate the tokens into a storyboard (`type` omitted or `"terminal"`). Compile light and dark. Do not type output the command did not print. If the command will not exit (a dev server) or cannot run, capture a command that does finish, such as the help output or `npm run`, and keep the dev command in the fence.

**Code.** `type: "code"`, `lang`, `code` copied from the repo, optional `focus` (1-based). Pair it with a terminal panel only when you also captured the command that runs that snippet. Schema: [../choreo/schema.md](../choreo/schema.md).

**UI.** Write a capture spec (`url` or `file`, `crop.selector`, `steps`). `crop.selector` is the heading plus the control, both fully inside the frame. Do not crop the whole page. Steps: `goto`, `move`, `click`, `type`, `hover`, `wait`, `scroll`. Try the project's dev script (`cd` into `appDir` first when the report has one). If auth, a database, or missing env blocks a later screen, ask once for a localhost URL or demo credentials and pass `--url`. If that screen still will not open, describe it from the component: its title, its buttons, and what it renders. One sentence, later in the path. Do not draw it, and do not swap in a prompt, a source file, or a route list.

`capture-ui.ts` fits the viewport to the crop, records at 2×, and refuses a crop that runs past the frame or a step whose target sits outside it. The PNG poster is the sharp frame. The GIF is the motion, scaled with a box filter into 256 colors. When the script throws, pick a tighter selector that still contains the heading and the control, and record again. Do not keep the failed frame. Embed the PNG when the words have to be read.

### 4. Write the README

Full mode follows [references/readme-shape.md](references/readme-shape.md). If `README.md` exists, keep accurate license, badges, links, and maintainer caveats. Embed with [references/github-embed.md](references/github-embed.md).

Asset-only mode stops after the files and a snippet the user can paste.

### 5. Check

- SVG: parses as XML, no `<style>`, no `@keyframes`, no `<script`, each file under 200 KB.
- GIF: starts with `GIF89a`, under 2 MB (hard stop 5 MB), about 3–6 seconds. Open the poster at README width. The heading is complete, the control is in the frame, and the type is sharp enough to read without zooming. A cut-off heading, soft type, a dev-tools badge, or an empty band means the crop is wrong. Tighten it and record again. If the words are the point, embed the PNG.
- Preview both themes around 890px wide. A feature sentence is a line of text, not a vertical stack. If it is stacked, it is inside a table next to an image. Move it out. Alt text describes the action.
- The quickstart shows a terminal SVG from a real capture, and the same commands in a fence.
- Paths in the README are relative and exist.
- Quickstart commands match `inspect` scripts or bins.

### 6. Manifest

Write `.github/live-readme.json` so a later refresh can re-run the same specs. Shape and example: [references/github-embed.md](references/github-embed.md). Keep the storyboard and GIF specs in `.github/assets/`.

### 7. Stop

Show the diff and the asset paths. One sentence on what a stranger now sees. Do not commit unless asked.

Refresh with `npx tsx <engine>/refresh.ts` from the target repo. It recompiles every `svg` item and re-records every `gif` item in `.github/live-readme.json`.
