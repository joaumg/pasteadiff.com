# pasteadiff

A **fast, private diff viewer** for the web. Paste or drop a git diff and read it side by side, word by word — with the real line numbers.

**[pasteadiff.com](https://pasteadiff.com)**

No server. No frameworks. No build step. No analytics. Just HTML, CSS and JavaScript.

## Features

- **Split and unified** views, switched instantly.
- **Word-level highlights** on paired `-`/`+` lines, so you see the actual edit.
- **Syntax colouring** for ~40 languages with a tiny, dependency-free tokenizer.
- **Real line numbers** from both sides of the diff.
- **Virtual scrolling**: a 36,000-line diff opens in about 60 ms and only ~50 rows ever exist in the DOM.
- **Search** inside the diff (`/` or `⌘F`), with match counts and jumps.
- **Collapsible files**, a filterable file list, and keyboard navigation.
- **Share links** that carry the diff in the URL fragment (gzipped), never to a server.
- **Drag, drop, paste, open file** — and ANSI-coloured terminal output is cleaned up automatically.
- Light and dark themes, remembered locally.

Nothing is uploaded. The diff never leaves the tab.

## Run it

It is a static site. Open `index.html` directly, or serve the folder:

```sh
python3 -m http.server 8080
# → http://localhost:8080
```

Any static host works. `CNAME` is included for GitHub Pages on `pasteadiff.com`.

## Project layout

```
index.html            app shell, landing page, dialogs
styles.css            design tokens, layout, diff rows, light/dark themes
js/parse.js           single-pass git / unified diff parser
js/highlight.js       line-oriented syntax tokenizer (no dependencies)
js/worddiff.js        LCS word diff for paired lines
js/virtual.js         variable-height virtual scroller (Fenwick tree + measurement)
js/render.js          parsed model → blocks → HTML
js/sample.js          the sample diff
js/app.js             UI wiring, search, share links, keyboard shortcuts
tools/parse-test.mjs  parser + word-diff tests (Node)
```

## How it stays fast

- The parser is one pass over the input, no regex-heavy line processing.
- Only the rows near the viewport are rendered. Heights are estimated first,
  measured once, and kept in a Fenwick tree so wrapped lines stay aligned and
  the scrollbar remains correct.
- Word diffs and syntax tokens are computed lazily, only for rows that become
  visible, then cached.
- No web fonts, no images, no runtime dependencies — one CSS file and about
  100 KB of JavaScript (unminified), with no network requests after load.

## Tests

```sh
node tools/parse-test.mjs
```

Covers git headers, new/deleted/renamed/binary files, quoted paths, plain
unified diffs, CRLF, `\ No newline`, zero-count hunks, ANSI codes, and the
word-diff heuristics.

## Browser support

Current Chrome, Safari, Firefox and Edge. Share links use `CompressionStream`
where available and fall back to a plain base64 payload.
