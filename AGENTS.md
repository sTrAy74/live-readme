# AGENTS.md — live-readme

Handover for any agent continuing this repo. Read this file before writing code.
Do not invent a new product. The decisions below are locked.

## What we are building

**live-readme** is one end-to-end agent skill that turns any repository into a
GitHub README a stranger can understand in one pass — with every important
claim backed by something that actually ran.

**One-line pitch:** Turn any repo into a living README — real feature GIFs,
animated CLI/code SVGs, and commands that were actually run.

**Invocation:** `/live-readme`

Run the project, show each feature working, write the page around those
artifacts, and leave a spec so the visuals can be regenerated when the code
changes.

## Locked product decisions

1. **One flagship skill** named `live-readme`. The terminal/code SVG compiler
   (today called choreo) is an engine inside it, not a second product.
2. **Visual mix, chosen per feature:**
   - A click or change the reader has to see move → 3–6s GIF, cropped to the
     heading and the control, cursor and click ripple, framed. Type the
     reader has to read is the PNG poster, not the GIF.
   - CLI / multi-step terminal / library snippet + output → animated SVG.
   - A UI screen, config, or a view where motion adds nothing → framed PNG.
3. **README shape** is a product page, not a wall of full-width GIFs:
   1. Title + one plain sentence + one verified try command.
   2. Hero visual (SVG for CLI/SDK, framed PNG for a UI someone reads, GIF only
      when the motion is the point).
   3. Features as a heading, two or three sentences, then the picture under
      the paragraph at 720px. Not a table cell beside the image. GitHub
      gives the image the column and stacks the words.
   4. Verified quickstart: a terminal SVG from a real capture, plus the same
      commands in a fence.
   5. Short architecture / how it works.
   6. `<details>` for flags, env, and config so the first screen stays short.
4. **Smart upgrade.** If `README.md` exists, keep accurate license, badges,
   links, and maintainer caveats. Do not silently delete real information.
   Do not commit, push, or open a PR unless the user asks.
5. **Assets in the target repo** go to `.github/assets/`. The recording spec
   goes to `.github/live-readme.json`.
6. **Two modes.**
   - Full README (default): inspect → capture → write the page.
   - Asset-only: one GIF, SVG, or PNG plus an embed snippet. Do not rewrite
     the README unless the user asked to embed it.
7. **Refresh.** `/live-readme refresh` re-runs the committed spec and
   regenerates stale assets. Do not pixel-diff GIFs; re-render from the spec.
8. **App boot.** Try the project's own dev script. If auth, a database, or
   missing env blocks the feature, ask once for a localhost URL or demo
   credentials. Never invent UI or type fake command output.
9. **No secrets in published files.** Skip `.env`, keys, lockfiles, `dist/`,
   and gitignored credential paths. Sanitize `$HOME` and token-like
   assignments before they land in SVG text, GIF frames, or markdown.

## GitHub rendering rules (do not regress these)

GitHub shows README images with `<img>`. Keep SVG free of script and style blocks.

- **SMIL only** for motion: `<animate>`, `<animateTransform>`, `<set>` as
  **children** of the element they move. No `xlink:href`.
- **No `<style>`, no `<script>`, no `@keyframes`, no external fonts, no
  `foreignObject`.** Do not ship CSS-animated SVGs.
- **Dark and light are two files**, not a media query inside the SVG.
  Embed with `<picture>`:

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.svg" />
  <img src=".github/assets/hero-light.svg" alt="What the animation shows" width="100%" />
</picture>
```

  Relative paths are correct inside a GitHub README. Absolute
  `raw.githubusercontent.com` URLs are for npm and other renderers; do not
  require them for the GitHub page itself.
- Keep each SVG **under ~200 KB** or GitHub's image proxy may flatten it to a
  still PNG. Prefer fewer animated elements.
- GIFs are the only motion format that autoplays for real UI recordings.
  Do not put a repo-local `.mp4` in the README and expect it to play.
- Body copy, commands, and links stay in Markdown so the page still works if
  images fail. Alt text describes the action, not the word "demo".

## Target layout

```text
live-readme/
├── AGENTS.md                      # this file
├── README.md                      # dogfood: the skill's own product-page README
├── package.json                   # name: live-readme; deps stay dev-only for THIS repo
├── skills/
│   └── live-readme/
│       ├── SKILL.md               # the only skill agents should install
│       ├── references/
│       │   ├── readme-shape.md
│       │   ├── github-embed.md    # picture, tables, size budgets, SMIL rules
│       │   └── grounding.md
│       └── scripts/               # run from the skill dir, not the target repo
│           ├── inspect.ts
│           ├── capture-cli.ts     # today's capture.ts, moved
│           ├── compile-svg.ts     # SMIL + paired light/dark files
│           ├── capture-ui.ts      # Playwright steps, cursor, crop
│           ├── encode-gif.ts      # gifenc + pngjs, no ffmpeg
│           └── refresh.ts
└── examples/                      # dogfood fixtures for this repo only
```

**Packaging rule.** A user in a Python, Rust, or Go repo must be able to run
`npx skills add <this-repo> --skill live-readme` without adding dependencies
to *their* `package.json`. Scripts resolve `node_modules` from the skill
install, or use Node builtins. Do not `npm install` inside the target project.
Add discovery links when the skill is real: `.cursor/skills/live-readme`,
`.claude/skills/live-readme`, `.agents/skills/live-readme`.

## Current code

What exists today is the engine, the `live-readme` skill, `refresh.ts`, and this repo's own dogfood README.

| Path | Status |
| --- | --- |
| `skills/choreo/scripts/capture.ts` | Works. Runs a real command, parses ANSI into tokens, redacts home paths and obvious secrets. |
| `skills/choreo/scripts/inspect.ts` | Milestone 5. Repo facts for README planning: manifests, scripts, bins, routes, on-screen labels, env key names, README headings. A nested web app is reported as `appDir`. |
| `skills/choreo/scripts/refresh.ts` | Milestone 7. Rebuilds every item in `.github/live-readme.json`. |
| `skills/choreo/scripts/compile.ts` | Milestones 2 and 4. Layouts: `single`, `split-horizontal`, `split-vertical`, `bento-3`. SMIL light/dark SVGs. `type: "code"` panels are Shiki-highlighted with optional `focus` lines. |
| `skills/live-readme/SKILL.md` plus `references/` | Milestone 6. The flagship skill. Scripts stay in `skills/choreo/scripts/` and are linked at `skills/live-readme/scripts`. |
| `skills/choreo/SKILL.md`, `schema.md` | SVG engine notes. The README workflow is `skills/live-readme/SKILL.md`. |
| `skills/choreo/scripts/capture-ui.ts`, `encode-gif.ts` | Milestone 3. Playwright steps, DOM cursor, click ripple, crop, window chrome. Box-filter scale, 256-color GIF, PNG poster for type. No ffmpeg. |
| `examples/choreo-hero.json`, `examples/choreo-hero-light.svg`, `examples/choreo-hero-dark.svg` | Terminal SVG dogfood. Light is the `<img>` fallback; dark is the `<picture>` source. |
| `examples/code-panel.json`, `examples/code-panel-light.svg`, `examples/code-panel-dark.svg` | Code-panel dogfood. Opening of `fitWidth` with line 2 focused. |
| `examples/fixture-app/index.html`, `examples/feature-gif.json`, `examples/feature.gif` | GIF dogfood. A real local page, not a stand-in for a failed dev server. |
| `package.json` name | May still say `choreo`. The product name is `live-readme`. |

Do not delete the compiler while moving it. Keep `npm run build:example`
working after each milestone.

## Asset and spec shapes

### `.github/live-readme.json` (target repo)

One file the refresh command can re-run. Illustrative, not a published schema yet:

```json
{
  "version": 1,
  "assetsDir": ".github/assets",
  "items": [
    {
      "id": "hero",
      "role": "hero",
      "kind": "svg",
      "storyboard": "choreo document, inlined or pathed"
    },
    {
      "id": "palette",
      "role": "feature",
      "kind": "gif",
      "url": "http://127.0.0.1:3000",
      "viewport": { "width": 960, "height": 600 },
      "crop": { "selector": "[data-feature=palette]", "pad": 24 },
      "steps": [
        { "type": "move", "selector": "button.primary" },
        { "type": "click", "selector": "button.primary" },
        { "type": "wait", "ms": 600 }
      ]
    }
  ]
}
```

GIF steps allowed in v1: `goto`, `move`, `click`, `type`, `hover`, `wait`,
`scroll`. Record at about 12 fps, 3–6 seconds, width around 960px, target
**under 2 MB**, hard stop at 5 MB. If a GIF will not fit, shorten the story
before dropping quality into mud.

### SVG storyboard

Keep the existing panel model (`id`, `title`, `step`, `prompt`, `command`,
`lines[]` of `{ tokens: [{ text, color, bold, dim }] }`, `connectFrom`,
`layout`, `loopSeconds`, `holdSeconds`). Add `type: "terminal" | "code"` when
code panels land. Colors stay named ANSI colors, not raw theme hex inside the
storyboard — the compiler maps them per light and dark file.

## Milestones

Finish one milestone before starting the next. Each one must leave
`npm run build:example` (or its renamed equivalent) green.

### M1 — Prototype compiler (done)

CLI capture + bento SVG + example hero. CSS animation. Local preview only.

### M2 — GitHub-safe SVG compiler (done in `skills/choreo/scripts/compile.ts`)

One storyboard emits `name-light.svg` and `name-dark.svg`:

- Inline SMIL only. Master loop uses `keyTimes` from 0 to 1, with a hold and
  a reset, matching today's beat model (type command → stream lines → beam →
  hold → reset).
- No `<style>` block. Fonts: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`.
- Beams are `<path>` children with `<animate>` on `stroke-dashoffset`.
- Dogfood `examples/choreo-hero-light.svg` and `-dark.svg`. Confirm file size
  and that a browser still animates them. Do not claim the animation plays on
  github.com until someone has viewed it there.

### M3 — Feature GIF, no ffmpeg (done)

`capture-ui.ts` + `encode-gif.ts`:

- Playwright drives the step list. Inject a DOM cursor that interpolates
  between points and a short click ripple. Do not rely on the OS cursor.
- Crop to the feature selector plus padding, then draw simple window chrome
  in the frame (three dots, radius). Not a full-desktop recording.
- Encode with `gifenc` and a 256-color palette. Scale with a box filter, not
  point sampling. `pngjs` for the poster. Embed that PNG when the type has to
  be read. No `ffmpeg`, `gifsicle`, or `vhs` on PATH.
- If the dev server cannot start, stop and ask once. Do not mock the UI.

### M4 — Code panels (done)

`type: "code"` panels: Shiki tokens for one snippet, dual theme (github-light
/ github-dark) baked into the two SVG files, optional line focus. Still SMIL.
Dogfood: `examples/code-panel.json` → `examples/code-panel-light.svg` and `-dark.svg`.

### M5 — Inspect (done)

`skills/choreo/scripts/inspect.ts` writes a JSON summary an agent can trust:
package manager, scripts, bin entries, framework, routes or CLI subcommands,
on-screen labels (`surface`), and `appDir` when the web app is not at the repo root.
`.env.example` keys (names only), existing README headings worth keeping.
Skips `.env`, lockfiles, and build output. Run `npm run inspect`.

### M6 — The skill (done)

`skills/live-readme/SKILL.md` plus `references/readme-shape.md`,
`references/github-embed.md`, and `references/grounding.md`. The skill directs
the agent. The scripts in `skills/choreo/scripts/` capture, compile, and encode.
The agent decides the story, trims noise, and writes Markdown.

Workflow the skill must enforce:

1. Scan the repo first. State what the project is, who it is for, and the path a person walks. Picture 2–4 of those steps. Routes and prompts are not the project.
2. Pick a visual per feature using the mix rules above.
3. Capture for real. Curate. Compile.
4. Draft the README in the product-page order. Upgrade, don't blank, an existing file.
5. Preview at ~890px wide in light and dark. Check overflow, contrast, alt text,
   relative paths, SVG < 200 KB, GIF < 2 MB.
6. Write `.github/live-readme.json` so refresh can repeat the run.
7. Show the user the diff. Stop before commit unless they asked.

Copy rules are in `references/grounding.md`: claims come from the repo or a captured run.

### M7 — Dogfood and packaging (done)

`README.md` points at `.github/assets/` produced from `.github/live-readme.json`.
`npm run refresh` rebuilds those assets. Install with `npx skills add . --skill live-readme`.
Discovery links: `.cursor/skills/live-readme`, `.claude/skills/live-readme`, `.agents/skills/live-readme`.

## Agent rules while implementing

- Stay inside the current milestone. Do not start GIF work during the SMIL rewrite.
- Prefer editing the existing compiler over a second compiler.
- Do not add ffmpeg, Python, or uv as requirements.
- Do not commit `.env`, captures that contain secrets, or `node_modules`.
- Verify SVG output by parsing XML and opening the file. Verify GIF output by
  checking dimensions, frame count, and file size — a successful process exit
  is not a demo.
- Do not claim an animation plays on github.com until someone has viewed it there.
