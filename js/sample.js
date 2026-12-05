/* ==========================================================================
   pasteadiff — sample diff used by "try a sample" and the demo.
   ========================================================================== */

(function (PD) {
  'use strict';

  PD.SAMPLE = String.raw`diff --git a/src/diff/parser.ts b/src/diff/parser.ts
index 7f3a1c2..b8e4d91 100644
--- a/src/diff/parser.ts
+++ b/src/diff/parser.ts
@@ -12,10 +12,11 @@ export function parseDiff(input: string): ParsedDiff {
   const lines = input.split(/\r?\n/);
   const files: DiffFile[] = [];
   let current: DiffFile | null = null;
   let hunk: DiffHunk | null = null;
 
   for (const line of lines) {
-    if (line.startsWith('diff --git')) {
-      current = createFile(line);
+    if (line.startsWith('diff --git ')) {
+      const paths = splitGitHeader(line.slice(11));
+      current = createFile(paths[0], paths[1]);
       files.push(current);
     } else if (line.startsWith('@@')) {
@@ -48,7 +49,9 @@ function splitGitHeader(rest: string) {
   if (rest.startsWith('"')) {
-    return parseQuoted(rest);
+    const [a, b] = parseQuoted(rest);
+    return [unquote(a), unquote(b)];
   }
 
   const split = rest.lastIndexOf(' b/');
-  return split === -1 ? [rest, rest] : [rest.slice(0, split), rest.slice(split + 1)];
+  if (split === -1) return [rest, rest];
+  return [rest.slice(0, split), rest.slice(split + 1)];
 }
@@ -102,9 +104,11 @@ export class DiffRenderer {
   private cache = new Map<string, RenderResult>();
 
   render(context: CanvasRenderingContext2D, diff: ParsedDiff, theme: Theme): void {
-    const start = performance.now();
+    const startedAt = performance.now();
     this.prepare(diff, theme);
     const rows = this.visibleRows(context);
-    for (const row of rows) this.paintRow(context, row, theme.foreground);
+    for (const row of rows) {
+      this.paintRow(context, row, theme.foreground, row.highlights ?? []);
+    }
     this.stats.lastRenderMs = performance.now() - startedAt;
   }
diff --git a/src/components/DiffView.tsx b/src/components/DiffView.tsx
new file mode 100644
index 0000000..2b7f0aa
--- /dev/null
+++ b/src/components/DiffView.tsx
@@ -0,0 +1,18 @@
+import { useMemo } from 'react';
+
+type Props = {
+  files: DiffFile[];
+  mode?: 'split' | 'unified';
+};
+
+export function DiffView({ files, mode = 'split' }: Props) {
+  const blocks = useMemo(() => buildBlocks(files, mode), [files, mode]);
+
+  return (
+    <div className="diff" role="table">
+      {blocks.map((block) => (
+        <Block key={block.id} block={block} />
+      ))}
+    </div>
+  );
+}
diff --git a/src/utils/colors.ts b/src/utils/colors.ts
deleted file mode 100644
index 4c1e9f7..0000000
--- a/src/utils/colors.ts
+++ /dev/null
@@ -1,6 +0,0 @@
-export const ADD_BG = '#0c1712';
-export const DEL_BG = '#190e10';
-
-export function tint(hex: string, alpha: number) {
-  return hex + Math.round(alpha * 255).toString(16);
-}
diff --git a/README.md b/README.md
index 91a2b3c..d4e5f60 100644
--- a/README.md
+++ b/README.md
@@ -3,6 +3,8 @@
 
 Paste a git diff and read it the way it was meant to be read.
 
-* Fast, line-oriented parsing
+* Fast, line-oriented parsing with word-level highlights
+* Side-by-side and unified views
+* Syntax colouring for 40+ languages
 * Keyboard friendly
 * Nothing leaves your browser
diff --git a/package.json b/package.json
index 2f8c1a0..7d3b4e2 100644
--- a/package.json
+++ b/package.json
@@ -5,6 +5,7 @@
   "private": true,
   "scripts": {
-    "dev": "vite",
+    "dev": "vite --host",
+    "build": "vite build",
     "preview": "vite preview",
     "test": "vitest run"
   },
diff --git a/src/render/layout.ts b/src/render/layout.ts
index 5b9e2c1..7a4d8f3 100644
--- a/src/render/layout.ts
+++ b/src/render/layout.ts
@@ -18,9 +18,14 @@ export function layout(nodes: Node[], width: number): Row[] {
   const rows: Row[] = [];
 
   for (const node of nodes) {
-    rows.push(measure(node, width));
+    rows.push(
+      measure(node, width)
+    );
   }
 
-  const total = rows.reduce((sum, row) => sum + row.height, 0);
+  const total = rows.reduce(
+    (sum, row) => sum + row.height,
+    0
+  );
   return rows;
 }
@@ -40,6 +45,6 @@ export function paint(row: Row): void {
   const style = resolveStyle(row);
 
-  drawText(row.text, row.x, row.y, style);
+  withOpacity(style.opacity, () => drawText(row.text, row.x, row.y, style));
 
   markPainted(row);
 }
@@ -58,6 +63,6 @@ function measure(node: Node, width: number): Row {
   const padding = node.padding ?? 0;
-  const contentWidth = node.children.reduce((acc, child) => acc + child.width, 0);
-  const height = node.height;
+  const totalWidth = node.children.reduce((acc, child) => acc + child.width, 0);
+  const height = node.height + (node.border ? 2 : 0);
 
-  return { width: contentWidth + padding, height };
+  return { width: totalWidth + padding, height };
 }
diff --git a/scripts/release.sh b/scripts/release.sh
old mode 100644
new mode 100755
diff --git a/src/util/time.ts b/src/utils/time.ts
similarity index 100%
rename from src/util/time.ts
rename to src/utils/time.ts
diff --git a/public/logo.png b/public/logo.png
index 3f2a1b4..9c8d7e6 100644
Binary files a/public/logo.png and b/public/logo.png differ
`;
})(window.PD = window.PD || {});
