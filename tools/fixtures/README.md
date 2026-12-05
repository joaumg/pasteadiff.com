# Highlighting fixtures

Real `git diff` output for eyeballing syntax coloring and the **Syntax** diff mode.
Drop a file onto pasteadiff (or paste its contents) to open it.

| File | What it exercises |
| --- | --- |
| `coloring-mixed.diff` | Broad coverage: TypeScript, Python, Go, Rust, Ruby, SQL, shell, CSS, HTML, YAML and Markdown. |
| `coloring-gaps.diff` | Language-specific scanners: Dockerfile directives and flags, C preprocessor lines, TSX/JSX tags and attributes, JSON keys, TOML tables and keys. |
| `structural-syntax.diff` | Switch the diff engine to **Syntax**. `blank.ts`, `format.ts` and `wrapper.ts` should show a “formatting only” chip and neutral rows; `rename.ts`, `move.ts`, `strings.ts` and `comments.ts` should highlight only the changed tokens. Toggle **Hide fmt** to collapse the formatting-only hunks. |
| `horizontal-scroll.diff` | Width behaviour. `src/00-short.ts` is tall enough to fill the viewport and must not scroll horizontally, even though `src/50-wide.ts` below it contains a very long line. Each file scrolls horizontally on its own and shows its own scrollbar at the bottom of its content. |
| `multi-horizontal-scroll.diff` | Three wide files of different lengths visible together with three short files. Scroll one wide file, then another: each keeps its own offset and its own scrollbar at the bottom of the file. |
| `all.diff` | All of the above in one file. |

## What to look for

- **coloring-mixed**: every file should look colored. If a whole file is plain, its
  language is not being detected or has no scanner.
- **coloring-gaps**: Dockerfile instructions, C `#include`/`#define`, JSX tags,
  JSON keys and TOML headers should all be colored.
- **structural-syntax**: in Syntax mode, whitespace/reflow-only hunks should not look
  like real additions/deletions, and renames should underline only the identifier.

These fixtures are parsed by `tools/highlight-test.mjs`, so rot in detection or token
classes shows up in CI as well.
