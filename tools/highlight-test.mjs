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

for (const f of ['highlight', 'structure', 'parse']) {
  vm.runInContext(fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'), ctx);
}
const PD = ctx.window.PD;
const H = PD.highlight;

let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log('  ok  ', name);
  else {
    failures++;
    console.log('  FAIL', name, extra === undefined ? '' : JSON.stringify(extra));
  }
}

function tokens(line, lang) {
  return H.tokenize(line, lang);
}

function checkTokens(label, line, lang, expected) {
  const toks = tokens(line, lang);
  const got = toks.map((t) => t.cls + ':' + line.slice(t.start, t.end));
  for (const [cls, text] of expected) {
    const hit = toks.some((t) => t.cls === cls && line.slice(t.start, t.end) === text);
    check(`${label}: ${cls} ${JSON.stringify(text)}`, hit, got);
  }
}

/* ── 1. language detection ────────────────────────────────────────────── */
{
  const cases = [
    ['src/app.ts', 'ts'],
    ['ui/Button.tsx', 'tsx'],
    ['src/app.jsx', 'jsx'],
    ['api/service.py', 'python'],
    ['cmd/main.go', 'go'],
    ['core/lib.rs', 'rust'],
    ['app/models/user.rb', 'ruby'],
    ['src/Main.java', 'java'],
    ['src/App.kt', 'kotlin'],
    ['src/App.swift', 'swift'],
    ['src/App.cs', 'csharp'],
    ['native/hello.c', 'c'],
    ['native/hello.cpp', 'cpp'],
    ['src/App.php', 'php'],
    ['src/app.lua', 'lua'],
    ['db/queries.sql', 'sql'],
    ['scripts/deploy.sh', 'shell'],
    ['web/theme.css', 'css'],
    ['web/theme.scss', 'scss'],
    ['web/index.html', 'html'],
    ['config/app.yaml', 'yaml'],
    ['package.json', 'json'],
    ['pyproject.toml', 'toml'],
    ['docs/notes.md', 'markdown'],
    ['Dockerfile', 'docker'],
    ['Makefile', 'make'],
    ['README.unknown', 'text'],
    ['Makefile.dev', 'text']
  ];
  for (const [path, lang] of cases) {
    check(`detect ${path}`, H.detect(path) === lang, H.detect(path));
  }
}

/* ── 2. token classes ─────────────────────────────────────────────────── */
checkTokens('ts keywords', 'export async function loadUser(id: string) {', 'ts', [
  ['kw', 'export'], ['kw', 'async'], ['kw', 'function'],
  ['fn', 'loadUser'], ['kw', 'string']
]);
checkTokens('ts call', 'const user = await fetchUser(id, { retries: 5 });', 'ts', [
  ['kw', 'const'], ['kw', 'await'], ['fn', 'fetchUser'], ['num', '5']
]);
checkTokens('ts comment', 'const MAX = 3; // limit', 'ts', [
  ['kw', 'const'], ['num', '3'], ['com', '// limit']
]);
checkTokens('python', 'def get(self, user_id: str) -> Optional[dict]:', 'python', [
  ['kw', 'def'], ['fn', 'get'], ['type', 'str'], ['type', 'Optional'], ['type', 'dict']
]);
checkTokens('python comment', 'return None  # nothing', 'python', [
  ['kw', 'return'], ['kw', 'None'], ['com', '# nothing']
]);
checkTokens('go', 'if err != nil {', 'go', [['kw', 'if'], ['kw', 'nil']]);
checkTokens('go call', 'fmt.Println("hi")', 'go', [['prop', 'Println'], ['str', '"hi"']]);
checkTokens('rust', 'let x: Option<String> = None;', 'rust', [
  ['kw', 'let'], ['type', 'Option'], ['type', 'String'], ['builtin', 'None']
]);
checkTokens('sql', 'SELECT id FROM users WHERE active = 1;', 'sql', [
  ['kw', 'SELECT'], ['kw', 'FROM'], ['kw', 'WHERE'], ['num', '1']
]);
checkTokens('shell', 'for f in *.ts; do', 'shell', [
  ['kw', 'for'], ['kw', 'in'], ['kw', 'do']
]);
checkTokens('css', 'body { color: #fff; }', 'css', [
  ['tag', 'body'], ['attr', 'color'], ['num', '#fff']
]);
checkTokens('html', '<div class="card">hi</div>', 'html', [
  ['tag', '<div'], ['attr', 'class'], ['str', '"card"'], ['tag', '</div']
]);
checkTokens('yaml', 'debug: false # off', 'yaml', [
  ['key', 'debug'], ['const', 'false'], ['com', '# off']
]);
check('yaml: inline comment is not part of the value',
  !tokens('debug: false # off', 'yaml').some((t) => t.cls === 'const' && 'debug: false # off'.slice(t.start, t.end) === 'false # off'));
checkTokens('markdown heading', '# Title', 'markdown', [['kw', '#'], ['head', ' Title']]);
checkTokens('markdown inline', 'Use `code` and [link](https://x)', 'markdown', [
  ['code', '`code`'], ['link', '[link]']
]);
checkTokens('json', '{"key": "value", "n": 1}', 'json', [
  ['key', '"key"'], ['key', '"n"'], ['str', '"value"'], ['num', '1']
]);
checkTokens('c', 'int main(void) {', 'c', [
  ['type', 'int'], ['fn', 'main'], ['type', 'void']
]);
checkTokens('c preprocessor', '#include <stdio.h>', 'c', [
  ['kw', '#include'], ['str', '<stdio.h>']
]);
checkTokens('c define', '#define MAX_ITEMS 32', 'c', [
  ['kw', '#define'], ['num', '32']
]);
checkTokens('dockerfile instruction', 'FROM node:22-alpine AS build', 'docker', [
  ['kw', 'FROM'], ['kw', 'AS'], ['num', '22-alpine']
]);
checkTokens('dockerfile flags', 'RUN npm ci --omit=dev', 'docker', [
  ['kw', 'RUN'], ['attr', '--omit']
]);
checkTokens('dockerfile comment', '# build stage', 'docker', [['com', '# build stage']]);
checkTokens('toml table', '[tool.poetry]', 'toml', [['head', '[tool.poetry]']]);
checkTokens('toml key', 'name = "demo"', 'toml', [['key', 'name'], ['str', '"demo"']]);
checkTokens('toml value', 'line-length = 100 # width', 'toml', [
  ['key', 'line-length'], ['num', '100'], ['com', '# width']
]);
checkTokens('tsx elements', 'const el = <div className="x">hi</div>;', 'tsx', [
  ['kw', 'const'], ['tag', '<div'], ['attr', 'className'], ['str', '"x"'], ['tag', '</div']
]);
checkTokens('tsx multiline attributes', '      disabled={busy}', 'tsx', [
  ['attr', 'disabled'], ['op', '=']
]);
checkTokens('template literal', 'const t = `btn-${tone}`;', 'ts', [
  ['kw', 'const'], ['str', '`btn-${tone}`']
]);

/* ── 3. painting, escaping and overlays ───────────────────────────────── */
{
  const plain = H.paint('a < b && c > d', 'text');
  check('paint: escapes markup', plain === 'a &lt; b &amp;&amp; c &gt; d', plain);

  const painted = H.paint('const x = 1;', 'js');
  check('paint: keeps token spans',
    painted.includes('<span class="tok-kw">const</span>') && painted.includes('<span class="tok-num">1</span>'),
    painted);

  const overlaid = H.paint('const x = 1;', 'js', [
    { start: 6, end: 7, cls: 'iw' },
    { start: 10, end: 11, cls: 'cur' }
  ]);
  check('paint: intraline overlay', overlaid.includes('class="iw"'), overlaid);
  check('paint: current hit overlay', overlaid.includes('hit cur'), overlaid);

  check('tokenize: text language is empty', H.tokenize('const x = 1;', 'text').length === 0);
  check('tokenize: unknown language is empty', H.tokenize('const x = 1;', 'nope').length === 0);
  check('tokenize: very long lines are skipped', H.tokenize('const ' + 'x'.repeat(7000), 'js').length === 0);
}

/* ── 4. fixture diffs parse and paint ─────────────────────────────────── */
{
  const dir = new URL('./fixtures/', import.meta.url);
  const read = (name) => fs.readFileSync(new URL(name, dir), 'utf8');
  const counts = {
    'coloring-mixed.diff': 11,
    'coloring-gaps.diff': 5,
    'structural-syntax.diff': 7,
    'all.diff': 32
  };

  const parsed = {};
  for (const [name, count] of Object.entries(counts)) {
    const r = PD.parse(read(name));
    parsed[name] = r;
    check(`fixture ${name}: parses`, !!r, r === null);
    if (r) check(`fixture ${name}: ${count} files`, r.files.length === count, r.files.length);
  }

  const mixed = parsed['coloring-mixed.diff'];
  if (mixed) {
    for (const f of mixed.files) {
      check(`fixture mixed: ${f.path} language`, f.lang !== 'text', f.lang);
      let painted = 0;
      for (const hunk of f.hunks) {
        for (const line of hunk.lines) {
          if (H.paint(line.s, f.lang).includes('<span class="tok-')) painted++;
        }
      }
      check(`fixture mixed: ${f.path} has colored lines`, painted > 0, painted);
    }
  }

  const gaps = parsed['coloring-gaps.diff'];
  if (gaps) {
    const expected = {
      'Dockerfile': 'docker',
      'native/hello.c': 'c',
      'ui/Button.tsx': 'tsx',
      'package.json': 'json',
      'pyproject.toml': 'toml'
    };
    for (const f of gaps.files) {
      check(`fixture gaps: ${f.path} language`, f.lang === expected[f.path], f.lang);
    }
  }
}

/* ── 5. structural fixtures ───────────────────────────────────────────── */
{
  const r = PD.parse(fs.readFileSync(new URL('./fixtures/structural-syntax.diff', import.meta.url), 'utf8'));
  check('structural fixture: parses', !!r);
  const expectFormatting = {
    'src/blank.ts': true,
    'src/format.ts': true,
    'src/wrapper.ts': true,
    'src/comments.ts': false,
    'src/move.ts': false,
    'src/rename.ts': false,
    'src/strings.ts': false
  };
  for (const f of r.files) {
    const sx = PD.structure.ensureHunk(f.hunks[0], f.lang);
    check(`structural: ${f.path} formatting-only`, sx.formattingOnly === expectFormatting[f.path],
      sx.formattingOnly);
    check(`structural: ${f.path} does not fall back`, sx.fallback === false, sx.fallback);
  }

  const rename = r.files.find((f) => f.path === 'src/rename.ts');
  check('structural: rename highlights changed tokens',
    rename.hunks[0].lines.some((l) => l.t !== ' ' && !!l._sr), null);
}

console.log(failures ? `\n${failures} FAILURES` : '\nall highlight tests passed');
process.exit(failures ? 1 : 0);
