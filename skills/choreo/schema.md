# choreo.json schema

## Root

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `layout` | `"single" \| "split-horizontal" \| "split-vertical" \| "bento-3"` | yes | Panel arrangement |
| `loopSeconds` | number | yes | Full animation loop length (try 8–14) |
| `holdSeconds` | number | no | Pause with all panels visible before reset (default ~25% of loop, capped at 3s) |
| `width` | number | no | SVG width (default `890`) |
| `height` | number | no | SVG height (defaults per layout) |
| `panels` | `Panel[]` | yes | 1–3 panels recommended |

## Panel

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `id` | string | yes | Unique; used by `connectFrom` and SVG ids |
| `type` | `"terminal" \| "code"` | no | Default `terminal`. `code` is highlighted with Shiki |
| `step` | string | no | Small badge in chrome (`"1"`, `"2"`, …) |
| `title` | string | yes | Chrome title |
| `prompt` | string | no | Terminal only. Default `"$ "` |
| `command` | string | terminal | Typed into the terminal (animated) |
| `lines` | `Line[]` | terminal | Output rows (may be empty) |
| `code` | string | code | Source. Highlighted separately for the light and dark SVG |
| `lang` | string | no | Shiki language. Default `plaintext` |
| `focus` | `number[]` | no | 1-based lines to mark after the snippet appears |
| `connectFrom` | string | no | Other panel `id` — draws animated beam into this panel |

## Line / Token

```ts
interface Line {
  tokens: Token[];
}

interface Token {
  text: string;
  color?: AnsiColor | "#rrggbb";
  bold?: boolean;
  dim?: boolean;
}
```

Named `AnsiColor` values:

`black` `red` `green` `yellow` `blue` `magenta` `cyan` `white`  
`bright-black` `bright-red` `bright-green` `bright-yellow`  
`bright-blue` `bright-magenta` `bright-cyan` `bright-white`

## Layouts

- **`single`** — one full-width terminal (default height ~320)
- **`split-horizontal`** — two side-by-side (~340)
- **`split-vertical`** — two stacked (~520)
- **`bento-3`** — left tall + two stacked right (~420); uses first 3 panels

## Capture → panel mapping

`capture.ts` writes:

```json
{
  "command": "npm run build",
  "exitCode": 0,
  "cols": 72,
  "lines": [{ "tokens": [{ "text": "✓ done", "color": "green" }] }]
}
```

Copy `command` + `lines` into a panel; add `id`, `title`, `step`, `prompt` yourself.

## Animation model

Per panel, in order:

1. **type** — reveal `command` character-by-character with blinking cursor  
2. **stream** — each output line fades/slides in  
3. **beam** — if `connectFrom` set, stroke-dash beam draws from source panel  
4. After all panels: **hold**, then **reset** (fade + clear) and loop

Weights scale with command length and line count so denser panels get more time.

## GitHub embedding constraints

The compiler writes two files: `<stem>-light.svg` and `<stem>-dark.svg`.

- Motion is inline SMIL (`<animate>` is a child of the element it moves)
- No `<script>`, no `<style>`, no `@keyframes`, no external fonts
- Keep each file under ~200 KB
- Embed with `<picture>`: dark file in `<source media="(prefers-color-scheme: dark)">`, light file on the `<img>` fallback
