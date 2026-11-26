import fs from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({
  window: {},
  performance: { now: () => 0 },
  console,
  Set,
  Map,
  Uint8Array,
  Int32Array,
  Float64Array,
  TextEncoder,
  TextDecoder
});

vm.runInContext(fs.readFileSync(new URL('../js/highlight.js', import.meta.url), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(new URL('../js/worddiff.js', import.meta.url), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(new URL('../js/parse.js', import.meta.url), 'utf8'), ctx);

const PD = ctx.window.PD;
let failures = 0;

function check(name, cond, extra) {
  if (cond) {
    console.log('  ok  ', name);
  } else {
    failures++;
    console.log('  FAIL', name, extra === undefined ? '' : JSON.stringify(extra));
  }
}

function parse(text) {
  return PD.parse(text);
}

/* ── 1. simple modified git diff ─────────────────────────────────────── */
{
  const text = [
    'diff --git a/src/a.js b/src/a.js',
    'index 1111111..2222222 100644',
    '--- a/src/a.js',
    '+++ b/src/a.js',
    '@@ -1,3 +1,4 @@ function hi() {',
    ' one',
    '-two',
    '+two changed',
    '+three',
    ' four'
  ].join('\n');

  const r = parse(text);
  check('parses one file', r.files.length === 1);
  const f = r.files[0];
  check('path', f.path === 'src/a.js' && f.dir === 'src/' && f.base === 'a.js', f.path);
  check('status modified', f.status === 'modified');
  check('hunk counts', f.hunks.length === 1 && f.hunks[0].lines.length === 5);
  check('additions/deletions', f.additions === 2 && f.deletions === 1, [f.additions, f.deletions]);
  check('line numbers',
    JSON.stringify(f.hunks[0].lines.map(l => [l.t, l.o, l.n])) ===
    JSON.stringify([[' ', 1, 1], ['-', 2, 0], ['+', 0, 2], ['+', 0, 3], [' ', 3, 4]]),
    f.hunks[0].lines.map(l => [l.t, l.o, l.n]));
  check('lang', f.lang === 'js', f.lang);
  check('section', f.hunks[0].section === 'function hi() {', f.hunks[0].section);
}

/* ── 2. new + deleted + rename + binary + mode ───────────────────────── */
{
  const text = [
    'diff --git a/new.ts b/new.ts',
    'new file mode 100644',
    'index 0000000..1111111',
    '--- /dev/null',
    '+++ b/new.ts',
    '@@ -0,0 +1,1 @@',
    '+const a = 1;',
    'diff --git a/gone.ts b/gone.ts',
    'deleted file mode 100644',
    'index 1111111..0000000',
    '--- a/gone.ts',
    '+++ /dev/null',
    '@@ -1 +0,0 @@',
    '-old',
    'diff --git a/old.ts b/newpath.ts',
    'similarity index 87%',
    'rename from old.ts',
    'rename to newpath.ts',
    'diff --git a/run.sh b/run.sh',
    'old mode 100644',
    'new mode 100755',
    'diff --git a/logo.png b/logo.png',
    'index 111..222 100644',
    'Binary files a/logo.png and b/logo.png differ'
  ].join('\n');

  const r = parse(text);
  check('5 files', r.files.length === 5, r.files.map(f => f.path));
  const [a, d, ren, mode, bin] = r.files;
  check('added', a.status === 'added' && a.oldPath === null && a.newPath === 'new.ts');
  check('deleted', d.status === 'deleted' && d.newPath === null && d.oldPath === 'gone.ts');
  check('renamed', ren.status === 'renamed' && ren.oldPath === 'old.ts' && ren.newPath === 'newpath.ts' && ren.similarity === '87');
  check('mode only', mode.status === 'modified' && mode.oldMode === '100644' && mode.newMode === '100755' && mode.hunks.length === 0);
  check('binary', bin.status === 'binary' && bin.binary === true);
}

/* ── 3. quoted paths ─────────────────────────────────────────────────── */
{
  const text = [
    'diff --git "a/dir with space/file name.js" "b/dir with space/file name.js"',
    '--- "a/dir with space/file name.js"',
    '+++ "b/dir with space/file name.js"',
    '@@ -1 +1 @@',
    '-a',
    '+b'
  ].join('\n');
  const r = parse(text);
  check('quoted path', r.files[0].path === 'dir with space/file name.js', r.files[0].path);
  check('quoted dir', r.files[0].dir === 'dir with space/', r.files[0].dir);
}

/* ── 4. plain unified diff without git header ────────────────────────── */
{
  const text = [
    '--- old/file.txt\t2024-01-01 10:00:00',
    '+++ new/file.txt\t2024-01-01 10:01:00',
    '@@ -1 +1 @@',
    '-hello',
    '+world'
  ].join('\n');
  const r = parse(text);
  check('plain diff file', r && r.files.length === 1);
  check('plain paths', r.files[0].oldPath === 'old/file.txt' && r.files[0].newPath === 'new/file.txt',
    [r.files[0].oldPath, r.files[0].newPath]);
  check('plain status rename', r.files[0].status === 'renamed', r.files[0].status);
}

/* ── 5. no newline marker + CRLF ─────────────────────────────────────── */
{
  const text = 'diff --git a/x b/x\r\n--- a/x\r\n+++ b/x\r\n@@ -1 +1 @@\r\n-old\r\n\\ No newline at end of file\r\n+new\r\n\\ No newline at end of file\r\n';
  const r = parse(text);
  const lines = r.files[0].hunks[0].lines;
  check('crlf stripped', lines[0].s === 'old', lines[0].s);
  check('noeol old', lines[0].noEol === true);
  check('noeol add', lines[1].noEol === true);
}

/* ── 6. multi-hunk + mode 0 counts ───────────────────────────────────── */
{
  const text = [
    'diff --git a/m.py b/m.py',
    '--- a/m.py',
    '+++ b/m.py',
    '@@ -10,0 +11,2 @@',
    '+a = 1',
    '+b = 2',
    '@@ -20,2 +23,0 @@',
    '-c = 3',
    '-d = 4'
  ].join('\n');
  const r = parse(text);
  check('two hunks', r.files[0].hunks.length === 2);
  check('zero old count', r.files[0].hunks[0].lines[0].n === 11);
  check('zero new count', r.files[0].hunks[1].lines[0].o === 20);
  check('python lang', r.files[0].lang === 'python', r.files[0].lang);
}

/* ── 7. git show preamble + garbage ──────────────────────────────────── */
{
  const r = parse('commit abcdef\nAuthor: Someone\nDate: today\n\n    message here\n\ndiff --git a/z b/z\n--- a/z\n+++ b/z\n@@ -1 +1 @@\n-a\n+b\n');
  check('ignores preamble', r && r.files.length === 1 && r.files[0].path === 'z');
  check('garbage is null', parse('hello world, not a diff') === null);
  check('empty is null', parse('   \n\n') === null);
  check('no crash on hunk header only', parse('@@ -1 +1 @@\n') !== null);

  const ansi = '\u001b[1mdiff --git a/a b/a\u001b[0m\n--- a/a\n+++ b/a\n@@ -1 +1 @@\n-\u001b[31mred\u001b[0m\n+\u001b[32mgreen\u001b[0m\n';
  const ra = parse(ansi);
  check('strips ansi', ra && ra.files.length === 1 && ra.files[0].path === 'a' &&
    ra.files[0].hunks[0].lines[0].s === 'red', ra && ra.files[0].hunks[0].lines[0].s);
}

/* ── 8. word diff ────────────────────────────────────────────────────── */
{
  const r1 = PD.worddiff.pair('const a = 1;', 'const a = 2;');
  check('worddiff simple', r1 && r1[0].length === 1 && r1[1].length === 1, r1);
  const r2 = PD.worddiff.pair('hello world', 'goodbye planet');
  check('worddiff dissimilar', r2 === null);
  const r3 = PD.worddiff.pair('foo(a, b)', 'foo(a, c)');
  check('worddiff args', r3 && r3[0][0].start > 0, r3);
  const r4 = PD.worddiff.pair('same', 'same');
  check('worddiff equal', r4 === null);
  const r5 = PD.worddiff.pair('      ', '   ');
  check('worddiff whitespace', r5 === null, r5);
}

console.log(failures ? `\n${failures} FAILURES` : '\nall parser tests passed');
process.exit(failures ? 1 : 0);
