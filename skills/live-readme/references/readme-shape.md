# README shape

A product page, not a wall of full-width GIFs. Body copy stays in Markdown so the page still works when images fail.

## Order

1. **Title and one sentence.** What it is, who it is for. Then one verified try command from `inspect` (`scripts` or `bins`), not a command you wish existed.
2. **Hero.** One visual. SVG pair for a CLI or library. GIF or framed PNG for a UI.
3. **Features.** The path a person walks, in the words on the screen. Two to four of those get a picture. Each pictured feature is a two-column row: short copy on the left, the GIF or SVG on the right. A step with no picture still gets a sentence. Route files and prompt text are not that sentence.
4. **Quickstart.** The commands a stranger runs next. Every command appears in the manifest, a bin path, or a captured run.
5. **How it works.** A short paragraph or list of the real entry files (`bins`, `routes`, key source files). Not a tour of every directory.
6. **Details.** `<details>` for env key names from `.env.example`, flags, and config. Names only. Never paste secret values.

## Keep when upgrading

From an existing README, carry over:

- License section and badge links that point at real files
- Maintainer caveats, status, and "not supported" notes
- External docs, demo, and issue links that still resolve
- Headings listed in `readmeHeadings` whose text is still true

Do not keep a heading just because it was there. Drop repeated promises, emoji feature lists, and claims the code does not back.

## Feature row

```html
<table>
<tr>
<td width="58%">

**Name.** One or two sentences. Then the real command or snippet.

</td>
<td width="42%">

picture or img

</td>
</tr>
</table>
```

Alternate image-left only when the screenshot is the thing being named. Do not stack four full-width GIFs.

## Asset-only

Do not reorder or rewrite the README. Return the embed snippet from `github-embed.md` and the file paths.
