# pasteadiff

A **fast, private diff viewer** for the web. Paste or drop a git diff and read it side by side, word by word — with the real line numbers.

**[pasteadiff.com](https://pasteadiff.com)**

No server. No frameworks. No build step. No analytics. Just HTML, CSS and JavaScript. MIT licensed.

## Two diff engines

The appbar toolbar switches the layout (**Split / Unified**), and the sub-toolbar switches the diff engine (**Text / Syntax**):

- **Text** — the classic line + word diff. Lines are paired, and the changed substrings on each pair are highlighted.
- **Syntax** — a client-side structural diff. Each hunk is tokenised with a language-aware lexer (strings and comments are atomic), whitespace is discarded, and both token streams are aligned across the whole hunk with an LCS. This means:
  - pure reformatting produces **zero** semantic changes and is labelled **formatting only**
  - added wrappers such as `draw(x)` → `wrap(draw(x))` highlight only the wrapper tokens
  - renamed identifiers align with their counterparts instead of becoming unrelated add/delete runs
  - tokens that moved across lines are still matched

  Rows whose tokens are unchanged are tinted neutrally, so the eye goes straight to the real edit.

Press `d` to toggle the engine.

The syntax engine is a lexical/delimiter-tree approximation, not a full AST parser. It needs no grammars and adds no download; it is not tree-sitter. Indentation-only changes in whitespace-sensitive languages (Python, YAML) may be treated as formatting.

## Features

- **Split and unified** views, switched instantly.
- **Word-level and structural** highlights.
- **Syntax colouring** for ~40 languages with a tiny, dependency-free tokenizer.
- **Real line numbers** from both sides of the diff.
- **Virtual scrolling**: a 36,000-line diff opens in about 60 ms and only ~50 rows ever exist in the DOM.
- **Search** inside the diff (`/` or `⌘F`), with match counts, case matching and jumps.
- **Collapsible folder tree** with aggregated line counts, keyboard navigation, expand/collapse all, and a filter that jumps on `Enter`.
- **Change navigation**: move between hunks with `j` / `k` or the toolbar arrows.
- **Collapsible file sections** with expand/collapse-all buttons (`Shift+E` / `Shift+C`); collapsing one file keeps the scroll position.
- **Per-file horizontal scrolling** in unified mode: each file keeps its own horizontal offset and shows its own scrollbar beneath its content (or use trackpad/wheel over the file), so one long line never widens the whole diff.
- **Hide formatting-only hunks** in Syntax mode (`h`), so reflow noise doesn't take up space.
- **Share links** that carry the diff in the URL fragment (gzipped), never to a server.
- **Drag, drop, paste, open file** — and ANSI-coloured terminal output is cleaned up automatically.
- Handles added/deleted/renamed/copied/binary files, mode-only changes, CRLF, quoted paths, `\ No newline`, and git-show preambles.
- Light and dark themes, remembered locally.
- **Installable and offline**: a manifest + service worker cache the app shell after the first visit.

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
index.html              app shell, landing page, dialogs
styles.css              design tokens, layout, diff rows, light/dark themes
manifest.webmanifest    PWA manifest
sw.js                   service worker (offline app shell)
js/parse.js             single-pass git / unified diff parser
js/highlight.js         line-oriented syntax tokenizer (no dependencies)
js/worddiff.js          LCS word diff for paired lines
js/structure.js         syntax-aware token/structural diff
js/virtual.js           variable-height virtual scroller (Fenwick tree + measurement)
js/render.js            parsed model → blocks → HTML
js/sample.js            the sample diff
js/app.js               UI wiring, search, share links, keyboard shortcuts
tools/parse-test.mjs    parser + word-diff tests (Node)
tools/highlight-test.mjs  syntax highlighting + fixture tests
tools/structural-test.mjs  structural diff + sample integration tests
tools/fixtures/         drop-in diffs for manual highlighting checks
tools/browser/          Playwright smoke tests
tools/serve.mjs         zero-dependency static server for the browser tests
package.json            test-only dev dependencies (Playwright)
playwright.config.mjs   browser test configuration
.github/workflows/      CI (unit + browser tests on every push and pull request)
LICENSE                 MIT
```

## How it stays fast

- The parser is one pass over the input, no regex-heavy line processing.
- Only the rows near the viewport are rendered. Heights are estimated first,
  measured once, and kept in a Fenwick tree so wrapped lines stay aligned and
  the scrollbar remains correct.
- Word diffs, syntax tokens and structural diffs are computed lazily, only for
  hunks that become visible, then cached. Structural hunks over 1,500 lines or
  12,000 tokens automatically fall back to the text engine.
- No web fonts, no images, no runtime dependencies — one CSS file and about
  125 KB of JavaScript (unminified), with no network requests after load.

## Tests

```sh
npm test                # parser, highlighting and structural suites
npm ci                  # once, installs the test-only Playwright dependency
npx playwright install chromium
npm run test:browser    # loads the app, exercises the tree/search/navigation/PWA
```

The Node suites cover git headers, new/deleted/renamed/binary files, quoted
paths, plain unified diffs, CRLF, `\ No newline`, zero-count hunks, ANSI codes,
the word-diff heuristics, language detection, token classes and escaping for the
supported languages, the fixture diffs, reformat-only hunks, wrappers, renames,
strings/comments, oversized hunks, and the bundled sample.

Everything runs on every push and pull request in
[`.github/workflows/tests.yml`](.github/workflows/tests.yml). The fixtures in
`tools/fixtures/` are also drop-in diffs for checking highlighting by eye.

## Browser support

Current Chrome, Safari, Firefox and Edge. Share links use `CompressionStream`
where available and fall back to a plain base64 payload.

## License

MIT — see [LICENSE](LICENSE).
