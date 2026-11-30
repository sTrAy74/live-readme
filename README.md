# live-readme

One skill that turns a repository into a GitHub README from real runs: an animated terminal or code SVG, a feature GIF with a visible cursor, and commands that exist in the project.

```bash
npm install
npm run refresh
```

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.svg" />
    <img src=".github/assets/hero-light.svg" width="100%" alt="npm run inspect prints packageManager npm, name live-readme, and kind cli" />
  </picture>
</p>

The lines in the hero are from `npm run inspect` on this repo. The build plan is in [AGENTS.md](./AGENTS.md).

## Features

<table>
<tr>
<td width="58%">

**Highlighted source.** `compile.ts` turns a `code` panel into two SMIL SVGs, GitHub Light and GitHub Dark. The snippet is the opening of `fitWidth` in `skills/choreo/scripts/encode-gif.ts`. Line 2 is the early return.

</td>
<td width="42%">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/code-dark.svg" />
  <img src=".github/assets/code-light.svg" width="100%" alt="fitWidth source, with the early return focused" />
</picture>

</td>
</tr>
<tr>
<td width="58%">

**A recorded page.** `capture-ui.ts` drives Playwright, draws a cursor and click ripple, crops the feature, and encodes a GIF with no ffmpeg. This recording is the fixture page in `examples/fixture-app/`.

</td>
<td width="42%">

<img src=".github/assets/palette.gif" width="100%" alt="Cursor selects Blue, then Amber, on the palette fixture" />

</td>
</tr>
</table>

## Quickstart

```bash
npm install
npm run refresh    # rebuilds .github/assets from .github/live-readme.json
npm run inspect    # prints repo facts, no .env values
```

Install the skill into an agent that reads this checkout:

```bash
npx skills add . --skill live-readme
```

When this repo has a Git remote, the same command takes that URL instead of `.`.

## How it works

The agent follows [`skills/live-readme/SKILL.md`](skills/live-readme/SKILL.md). The engines it runs are in `skills/choreo/scripts/`:

| Script | Role |
| --- | --- |
| `inspect.ts` | Manifests, scripts, bins, routes, env key names, README headings |
| `capture.ts` | A real command, ANSI tokens, home paths and obvious secrets redacted |
| `compile.ts` | Storyboard to `*-light.svg` and `*-dark.svg` |
| `capture-ui.ts` | Page steps to a GIF and a poster PNG |
| `refresh.ts` | Re-runs `.github/live-readme.json` |

This checkout links the skill for Cursor, Claude, and other agents that look in `.cursor/skills`, `.claude/skills`, and `.agents/skills`.

## Details

<details>
<summary>SVG layouts</summary>

`single`, `split-horizontal`, `split-vertical`, and `bento-3`. Field list: [`skills/choreo/schema.md`](skills/choreo/schema.md).

</details>

## License

MIT
