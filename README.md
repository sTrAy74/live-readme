# choreo

<p align="center">
  <img src="./examples/choreo-hero.svg" width="100%" alt="Choreo animated multi-panel terminal storyboard" />
</p>

**Choreographed multi-panel terminal storyboards** as GitHub-native animated SVGs — automatic dark/light mode, no GIF grain, no video player.

Cursor Agent Skill + TypeScript compiler. The agent designs the story and captures real CLI output; `compile.ts` turns a declarative `choreo.json` into a looping SVG safe for README `<img>` tags.

## Why

Hand-authoring CSS `@keyframes` timelines inside SVG is miserable (no flex text, no delay-across-loops). Tools like `svg-term` do one window. Choreo does **cause → effect across panels** with beams, typing, and streamed ANSI — compiled deterministically.

## Quick start

```bash
npm install
npm run build:example   # writes examples/choreo-hero.svg
```

Capture a real command:

```bash
npm run capture -- --out .capture/demo.json -- npm -v
```

Compile a storyboard:

```bash
npm run compile -- examples/choreo-hero.json -o examples/choreo-hero.svg
```

## Skill install

Copy or symlink into a project:

```bash
mkdir -p .cursor/skills
ln -s "$(pwd)/skills/choreo" .cursor/skills/choreo
```

Or drop `skills/choreo/` into your personal Agent Store. Then ask the agent:

> Use the choreo skill to add an animated README demo for this CLI.

## Layouts

| Layout | Panels |
|--------|--------|
| `single` | One terminal |
| `split-horizontal` | Two side-by-side |
| `split-vertical` | Two stacked |
| `bento-3` | Left tall + two stacked right |

See [`skills/choreo/schema.md`](skills/choreo/schema.md) for the full JSON schema and [`skills/choreo/SKILL.md`](skills/choreo/SKILL.md) for the agent playbook.

## License

MIT
