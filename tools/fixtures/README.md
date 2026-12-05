# Highlighting fixtures

Real `git diff` output for eyeballing syntax coloring and the **Syntax** diff mode.
Drop a file onto pasteadiff (or paste its contents) to open it.

| File | What it exercises |
| --- | --- |
| `coloring-mixed.diff` | Control group: TypeScript, Python, Go, Rust, Ruby, SQL, shell, CSS, HTML, YAML and Markdown. All of these should have keyword, string, number, comment and function coloring. |
| `coloring-gaps.diff` | Known weak spots: Dockerfile directives (`FROM`, `RUN`, `ENV`), C preprocessor lines (`#include`, `#define`), TSX/JSX tags and attributes, JSON keys, TOML table headers and keys. |
| `structural-syntax.diff` | Switch the diff engine to **Syntax**. `blank.ts`, `format.ts` and `wrapper.ts` should show a “formatting only” chip and neutral rows; `rename.ts`, `move.ts`, `strings.ts` and `comments.ts` should highlight only the changed tokens. |
| `all.diff` | All of the above in one file. |

## What to look for

- **coloring-mixed**: every file should look colored. If a whole file is plain, its
  language is not being detected or has no scanner.
- **coloring-gaps**: currently expected to look wrong in places — this fixture exists
  to pin down which languages need work.
- **structural-syntax**: in Syntax mode, whitespace/reflow-only hunks should not look
  like real additions/deletions, and renames should underline only the identifier.
