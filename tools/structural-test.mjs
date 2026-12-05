import fs from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({
  window: {},
  performance: { now: () => 0 },
  console,
  Set,
  Map,
  Int32Array,
  Uint8Array,
  Uint32Array,
  Float64Array,
  Array
});

for (const f of ['highlight', 'structure', 'parse', 'sample']) {
  vm.runInContext(fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'), ctx);
}
const PD = ctx.window.PD;
const S = PD.structure;

let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log('  ok  ', name);
  else {
    failures++;
    console.log('  FAIL', name, extra === undefined ? '' : JSON.stringify(extra));
  }
}

/* 1. whitespace / reflow only */
{
  const r = S.diffLines(['foo(a, b);'], ['foo(', '  a,', '  b', ');'], 'js');
  check('reflow: no changed tokens', r.changed === 0, r.changed);
  check('reflow: old line clean', r.old[0] === null);
  check('reflow: new lines clean', r.new.every((x) => x === null));

  const hunk = {
    lines: [
      { t: '-', s: 'foo(a, b);' },
      { t: '+', s: 'foo(' },
      { t: '+', s: '  a,' },
      { t: '+', s: '  b' },
      { t: '+', s: ');' }
    ]
  };
  S.ensureHunk(hunk, 'js');
  check('reflow: hunk flagged formatting-only', hunk._sx.formattingOnly === true);
  check('reflow: all lines neutral', hunk.lines.every((l) => l._sfmt === true));
}

/* 1b. blank-line-only change */
{
  const hunk = {
    lines: [
      { t: ' ', s: 'const a = 1;' },
      { t: '+', s: '' },
      { t: ' ', s: 'const b = 2;' }
    ]
  };
  S.ensureHunk(hunk, 'js');
  check('blank line: formatting-only hunk', hunk._sx.formattingOnly === true);
  check('blank line: neutral', hunk.lines[1]._sfmt === true);
}

/* 1c. added file keeps blank lines green */
{
  const hunk = {
    lines: [
      { t: '+', s: 'const a = 1;' },
      { t: '+', s: '' },
      { t: '+', s: 'const b = 2;' }
    ]
  };
  S.ensureHunk(hunk, 'js');
  check('added file: not formatting-only', hunk._sx.formattingOnly === false);
  check('added file: blank line stays added', hunk.lines[1]._sfmt === false);
  check('added file: code lines highlighted', !!hunk.lines[0]._sr && !!hunk.lines[2]._sr);
}

/* 2. wrapper */
{
  const r = S.diffLines(['foo(x)'], ['wrap(foo(x))'], 'js');
  check('wrapper: old fully matched', r.old[0] === null, r.old[0]);
  check('wrapper: new wrapper highlighted', !!r.new[0] &&
    r.new[0].some((x) => x.start === 0 && x.end === 5), r.new[0]);
  check('wrapper: few changed tokens', r.changed > 0 && r.changed <= 6, r.changed);
}

/* 2b. insertion inside a line must not tint the base line as formatting */
{
  const hunk = {
    lines: [
      { t: '-', s: 'const MAX_RETRIES = 3;' },
      { t: '-', s: 'const cache = new Map();' },
      { t: '+', s: 'const MAX_RETRIES = 5;' },
      { t: '+', s: 'const cache = new Map<string, User>();' }
    ]
  };
  S.ensureHunk(hunk, 'ts');
  check('insertion: hunk is not formatting-only', hunk._sx.formattingOnly === false);
  check('insertion: changed lines use add/del colours',
    hunk.lines[0]._sfmt === false && hunk.lines[2]._sfmt === false);
  check('insertion: base line is not tinted as formatting', hunk.lines[1]._sfmt === false);
  check('insertion: new side is highlighted', !!hunk.lines[3]._sr);
}

/* 3. rename */
{
  const r = S.diffLines(['const contentWidth = 1;'], ['const totalWidth = 1;'], 'js');
  check('rename: one range per side', !!r.old[0] && r.old[0].length === 1 &&
    !!r.new[0] && r.new[0].length === 1, [r.old[0], r.new[0]]);
  check('rename: not formatting-only', r.changed > 0);
}

/* 4. added content */
{
  const r = S.diffLines([], ['const a = 1;'], 'js');
  check('added: no old lines', r.old.length === 0);
  check('added: every token marked', !!r.new[0] && r.new[0].length > 0, r.new[0]);
}

/* 5. strings are atomic */
{
  const r = S.diffLines(['x = "a(b,c";'], ['x = "a(b,d";'], 'js');
  check('string: single changed range each side',
    !!r.old[0] && r.old[0].length === 1 && !!r.new[0] && r.new[0].length === 1,
    [r.old[0], r.new[0]]);
}

/* 6. comments are atomic */
{
  const r = S.diffLines(['// a, b'], ['// a, c'], 'js');
  check('comment: changed as one token', !!r.old[0] && r.old[0].length === 1, r.old[0]);
}

/* 7. context mapping */
{
  const hunk = {
    lines: [
      { t: ' ', s: 'ctx' },
      { t: '-', s: 'a = 1;' },
      { t: '+', s: 'a = 2;' },
      { t: ' ', s: 'tail' }
    ]
  };
  S.ensureHunk(hunk, 'js');
  check('context: no ranges', hunk.lines[0]._sr === null);
  check('context: del range', !!hunk.lines[1]._sr && hunk.lines[1]._sr.length === 1);
  check('context: add range', !!hunk.lines[2]._sr && hunk.lines[2]._sr.length === 1);
  check('context: tail clean', hunk.lines[3]._sr === null);
}

/* 8. unbalanced input must not throw */
{
  let ok = false;
  try { ok = !!S.diffLines(['foo((a]'], ['foo((a)'], 'js'); } catch (e) { ok = false; }
  check('unbalanced: no crash', ok);
}

/* 9. huge hunks fall back */
{
  const lines = [];
  for (let i = 0; i < 1600; i++) lines.push('value' + i);
  const r = S.diffLines(lines, lines, 'js');
  check('large: fallback', r.fallback === true);
}

/* 10. braces / structure preserved across lines */
{
  const oldCode = [
    'function f(a) {',
    '  return a + 1;',
    '}'
  ];
  const newCode = [
    'function f(a)',
    '{',
    '  return a + 1;',
    '}'
  ];
  const r = S.diffLines(oldCode, newCode, 'js');
  check('braces reflow: no changes', r.changed === 0, r.changed);
}

/* 11. the sample's reformat hunk is recognised */
{
  const parsed = PD.parse(PD.SAMPLE);
  check('sample: nine files', parsed.files.length === 9, parsed.files.length);

  const layout = parsed.files.find((f) => f.path === 'src/render/layout.ts');
  check('sample: layout has three hunks', !!layout && layout.hunks.length === 3);

  const reflow = PD.structure.ensureHunk(layout.hunks[0], layout.lang);
  check('sample: reflow hunk is formatting-only', reflow.formattingOnly === true);

  const wrap = PD.structure.ensureHunk(layout.hunks[1], layout.lang);
  check('sample: wrapper hunk has changes', wrap.formattingOnly === false && wrap.changed > 0);

  const rename = PD.structure.ensureHunk(layout.hunks[2], layout.lang);
  check('sample: rename hunk has changes', rename.formattingOnly === false && rename.changed > 0);
}

console.log(failures ? `\n${failures} FAILURES` : '\nall structural tests passed');
process.exit(failures ? 1 : 0);
