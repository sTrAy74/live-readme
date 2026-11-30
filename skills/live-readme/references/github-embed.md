# GitHub embeds

GitHub shows README images with `<img>`. Keep SVG free of script and style blocks.

## Animated SVG

`compile.ts` emits two files. Motion is inline SMIL. Do not add a `<style>` block, `@keyframes`, `<script>`, external fonts, or `foreignObject`.

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.svg" />
  <img src=".github/assets/hero-light.svg" width="100%" alt="What the animation shows" />
</picture>
```

Relative paths. Each SVG under ~200 KB or GitHub's image proxy may flatten it to a still PNG.

## GIF and PNG

A GIF is for a short motion. A framed PNG is for type the reader has to read. A repo-local `.mp4` will not play.

```html
<img src=".github/assets/hero.png" width="720" alt="The heading and the control the reader has to read" />
```

```html
<img src=".github/assets/palette.gif" width="720" alt="Cursor picks Blue, then Amber" />
```

Alt text is the action, not the word "demo". Set `width="720"` on a UI image. `width="100%"` inside a table cell lets the image take the row and crush the words. GIF target under 2 MB. Hard stop 5 MB. If it will not fit, shorten the steps. Do not ship a whole page as a GIF.

The try command is a terminal SVG from `capture.ts` and `compile.ts`, embedded with the `<picture>` block above. Repeat the commands in a fence under it.

`capture-ui.ts` writes the `.png` poster next to the GIF. Embed the PNG when the words are the point.

## Manifest

`.github/live-readme.json` points at the specs, not at invented output.

```json
{
  "version": 1,
  "assetsDir": ".github/assets",
  "items": [
    {
      "id": "hero",
      "role": "hero",
      "kind": "svg",
      "storyboard": ".github/assets/hero.json"
    },
    {
      "id": "palette",
      "role": "feature",
      "kind": "gif",
      "spec": ".github/assets/palette.json"
    }
  ]
}
```

- `storyboard` is the JSON passed to `compile.ts`.
- `spec` is the JSON passed to `capture-ui.ts`.
- `kind` is `svg`, `gif`, or `png`.
- `role` is `hero` or `feature`.

From the target repo, `npx tsx <engine>/refresh.ts` recompiles every `svg` item and re-records every `gif` item. Do not pixel-diff GIFs.
