# README shape

A product page, not a wall of full-width GIFs. Body copy stays in Markdown so the page still works when images fail.

## Order

1. **Title and one sentence.** What it is, who it is for. Then one verified try command from `inspect` (`scripts` or `bins`), not a command you wish existed.
2. **Hero.** One visual. SVG pair for a CLI or library. For a UI, a framed PNG of the heading and the first control. A GIF only when the motion is the point.
3. **Features.** The path a person walks, in the words on the screen. Two to four of those get a picture. Write each one as a markdown heading and two or three sentences: what you do, what the screen shows, what you can do next. The picture sits under that paragraph, at `width="720"`, not beside it. A picture someone has to read is a PNG. A GIF is the short motion, cropped to that heading and control. A step with no picture still gets a sentence in the same section. A missing key is that sentence, not the opening of the page. Route files and prompt text are not that sentence.
4. **Quickstart.** The try command is a terminal SVG from a real `capture.ts` run, compiled to light and dark. The same commands stay in a fence under the picture so they can be copied, and so the page still works if the image fails. Every command appears in the manifest, a bin path, or that capture.
5. **How it works.** A short paragraph or list of the real entry files (`bins`, `routes`, key source files). Not a tour of every directory.
6. **Details.** `<details>` for env key names from `.env.example`, flags, and config. Names only. Never paste secret values.

## Keep when upgrading

From an existing README, carry over:

- License section and badge links that point at real files
- Maintainer caveats, status, and "not supported" notes
- External docs, demo, and issue links that still resolve
- Headings listed in `readmeHeadings` whose text is still true

Do not keep a heading just because it was there. Drop repeated promises, emoji feature lists, and claims the code does not back.

## Feature

Do not put the explanation in a `<table>` beside the image. GitHub gives the image the width, and the words wrap to one or two per line.

```markdown
**Name.** What you do, what the screen changes to, and what you can do next. Use the words from the scan.

<img src=".github/assets/step.png" width="720" alt="What the screen shows after the action" />
```

Cap the image at 720 pixels. Do not stack four full-width GIFs.

## Asset-only

Do not reorder or rewrite the README. Return the embed snippet from `github-embed.md` and the file paths.
