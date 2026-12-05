/* ==========================================================================
   pasteadiff — a tiny, dependency-free syntax highlighter.
   Line-oriented and stateless: perfect for diff lines, fast enough to run
   while scrolling.
   ========================================================================== */

(function (PD) {
  'use strict';

  /* ── escaping ──────────────────────────────────────────────────────────── */

  const ESC_RE = /[&<>]/g;
  const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

  function escapeHtml(s) {
    return s.replace(ESC_RE, function (c) { return ESC_MAP[c]; });
  }

  /* ── token class ids (fast paint path) ─────────────────────────────────── */

  const CLASSES = ['', 'kw', 'str', 'num', 'com', 'fn', 'type', 'const',
    'builtin', 'op', 'tag', 'attr', 'prop', 'key', 'head', 'em', 'link', 'code', 'ins', 'del'];
  const CLASS_ID = Object.create(null);
  for (let i = 0; i < CLASSES.length; i++) CLASS_ID[CLASSES[i]] = i;

  /* ── helpers ───────────────────────────────────────────────────────────── */

  const IDENT_START = /[A-Za-z_$]/;
  const IDENT_PART = /[A-Za-z0-9_$]/;

  function isDigit(c) { return c >= 48 && c <= 57; }
  function isIdentStart(c) {
    return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
  }
  function isIdentPart(c) {
    return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) ||
      c === 95 || c === 36;
  }

  function set(str) {
    const s = new Set();
    if (!str) return s;
    const parts = str.split(/\s+/);
    for (let i = 0; i < parts.length; i++) if (parts[i]) s.add(parts[i]);
    return s;
  }

  /* ── keyword tables ────────────────────────────────────────────────────── */

  const K_JS = set('as async await break case catch class const continue debugger ' +
    'default delete do else enum export extends false finally for from function get if ' +
    'implements import in instanceof interface let new null of package private protected ' +
    'public readonly return set static super switch this throw true try type typeof var ' +
    'void while with yield satisfies declare abstract namespace keyof infer never unknown ' +
    'any string number boolean object symbol bigint undefined accessor override');

  const T_JS = set('Object Array String Number Boolean Function Promise Map Set WeakMap ' +
    'WeakSet Date RegExp Error TypeError RangeError JSON Math Symbol BigInt Intl Proxy ' +
    'Reflect Iterator Generator ArrayBuffer DataView Uint8Array Int8Array Uint16Array ' +
    'Int16Array Uint32Array Int32Array Float32Array Float64Array Record Partial Readonly ' +
    'Required Pick Omit Exclude Extract NonNullable ReturnType Awaited');

  const C_JS = set('console window document globalThis process module exports require ' +
    'setTimeout setInterval clearTimeout clearInterval queueMicrotask fetch structuredClone ' +
    'localStorage sessionStorage navigator location history crypto performance');

  const K_TS = set('interface type enum implements declare namespace module abstract ' +
    'readonly public private protected override infer keyof unique asserts is');

  const K_PY = set('and as assert async await break case class continue def del elif else ' +
    'except finally for from global if import in is lambda match nonlocal not or pass raise ' +
    'return try while with yield None True False self cls');

  const T_PY = set('int float str bool list dict set tuple bytes bytearray object type ' +
    'complex frozenset range slice memoryview Exception ValueError TypeError KeyError ' +
    'IndexError AttributeError RuntimeError StopIteration');

  const C_PY = set('print len range enumerate zip map filter sum min max abs round sorted ' +
    'reversed open isinstance issubclass super getattr setattr hasattr repr input format ' +
    'iter next id hash vars dir any all');

  const K_GO = set('break case chan const continue default defer else fallthrough for func ' +
    'go goto if import interface map package range return select struct switch type var ' +
    'nil true false iota');

  const T_GO = set('bool byte complex64 complex128 error float32 float64 int int8 int16 ' +
    'int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr any comparable');

  const C_GO = set('append cap close complex copy delete imag len make new panic print ' +
    'println real recover');

  const K_RS = set('as async await break const continue crate dyn else enum extern false fn ' +
    'for if impl in let loop match mod move mut pub ref return self Self static struct super ' +
    'trait true type unsafe use where while yield');

  const T_RS = set('i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char ' +
    'str String Vec Option Result Box Rc Arc HashMap HashSet BTreeMap BTreeSet Cow Cell ' +
    'RefCell Mutex RwLock Path PathBuf CString CStr Duration Instant');

  const C_RS = set('println print format vec panic assert assert_eq assert_ne write ' +
    'writeln Some None Ok Err todo unreachable');

  const K_JAVA = set('abstract assert break case catch class const continue default do else ' +
    'enum extends final finally for goto if implements import instanceof interface native ' +
    'new package private protected public return static strictfp super switch synchronized ' +
    'this throw throws transient try volatile while var record sealed permits yield true ' +
    'false null');

  const T_JAVA = set('boolean byte char double float int long short void String Object ' +
    'Integer Long Double Float Boolean Character Byte Short List Map Set ArrayList HashMap ' +
    'HashSet Optional Stream Exception RuntimeException Thread Runnable');

  const K_C = set('auto break case const continue default do else enum extern for goto if ' +
    'inline register restrict return sizeof static struct switch typedef union volatile while ' +
    'class namespace template typename public private protected virtual override final new ' +
    'delete this nullptr true false constexpr noexcept using throw try catch operator');

  const T_C = set('void bool char short int long float double signed unsigned size_t ssize_t ' +
    'int8_t int16_t int32_t int64_t uint8_t uint16_t uint32_t uint64_t FILE std string vector ' +
    'map set unique_ptr shared_ptr');

  const K_CS = set('abstract as base break case catch checked class const continue default ' +
    'delegate do else enum event explicit extern finally fixed for foreach goto if implicit ' +
    'in interface internal is lock namespace new operator out override params private ' +
    'protected public readonly ref return sealed sizeof stackalloc static struct switch this ' +
    'throw try typeof unchecked unsafe using virtual volatile while async await var record ' +
    'true false null');

  const K_KT = set('as break class continue do else false for fun if in interface is null ' +
    'object package return super this throw true try typealias typeof val var when while by ' +
    'catch constructor delegate dynamic field file finally get import init param property ' +
    'receiver set where actual abstract annotation companion const crossinline data enum ' +
    'expect external final infix inline inner internal lateinit noinline open operator out ' +
    'override private protected public reified sealed suspend tailrec vararg');

  const K_SWIFT = set('associatedtype class deinit enum extension fileprivate func import ' +
    'init inout internal let open operator private protocol public rethrows static struct ' +
    'subscript typealias var break case continue default defer do else fallthrough for guard ' +
    'if in repeat return switch where while as catch false is nil super self Self throw ' +
    'throws true try async await some any');

  const K_RB = set('BEGIN END alias and begin break case class def defined? do else elsif ' +
    'end ensure false for if in module next nil not or redo rescue retry return self super ' +
    'then true undef unless until when while yield require require_relative attr_accessor ' +
    'attr_reader attr_writer include extend prepend private protected public');

  const K_PHP = set('abstract and array as break callable case catch class clone const ' +
    'continue declare default die do echo else elseif empty enddeclare endfor endforeach ' +
    'endif endswitch endwhile eval exit extends final finally fn for foreach function global ' +
    'goto if implements include include_once instanceof insteadof interface isset list ' +
    'match namespace new or print private protected public readonly require require_once ' +
    'return static switch throw trait try unset use var while xor yield true false null');

  const K_SH = set('if then else elif fi case esac for while until do done in function ' +
    'select time coproc return break continue local export readonly declare typeset unset ' +
    'shift source alias eval exec exit trap set unalias true false');

  const K_SQL = set('select from where and or not insert into values update set delete ' +
    'create table alter drop index view join left right inner outer full on group by order ' +
    'having limit offset union all distinct as case when then else end is null in like ' +
    'between exists primary key foreign references default unique check constraint cascade ' +
    'with recursive returning using asc desc');

  const K_LUA = set('and break do else elseif end false for function goto if in local nil ' +
    'not or repeat return then true until while self');

  const K_YAML = set('true false null yes no on off');

  /* ── scanners ──────────────────────────────────────────────────────────── */

  function makeGeneric(cfg) {
    const lineComments = cfg.line || null;
    const block = cfg.block || null;
    const quotes = cfg.quotes || null;
    const triple = !!cfg.triple;
    const ops = cfg.ops || '';
    const kw = cfg.kw || null;
    const types = cfg.types || null;
    const consts = cfg.consts || null;
    const builtins = cfg.builtins || null;
    const ci = !!cfg.ci;
    const upperTypes = !!cfg.upperTypes;
    const rustLifetime = !!cfg.rustLifetime;
    const atRules = !!cfg.atRules;
    const preproc = !!cfg.preproc;
    const jsonKeys = !!cfg.jsonKeys;
    const template = !!cfg.template;

    return function scan(line) {
      const toks = [];
      const n = line.length;
      let i = 0;

      while (i < n) {
        const c = line[i];
        const code = line.charCodeAt(i);

        if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }

        /* C-family preprocessor directive at the start of the line. */
        if (preproc && c === '#' && line.slice(0, i).trim() === '') {
          let j = i + 1;
          while (j < n && (line[j] === ' ' || line[j] === '\t')) j++;
          let k = j;
          while (k < n && isIdentPart(line.charCodeAt(k))) k++;
          toks.push({ start: i, end: k, cls: 'kw' });
          i = k;
          const directive = line.slice(j, k);
          if (/^include(_next)?$/.test(directive)) {
            let p = i;
            while (p < n && (line[p] === ' ' || line[p] === '\t')) p++;
            if (line[p] === '<') {
              let q = p + 1;
              while (q < n && line[q] !== '>') q++;
              if (q < n) q++;
              toks.push({ start: p, end: q, cls: 'str' });
              i = q;
            }
          }
          continue;
        }

        if (lineComments) {
          let hit = false;
          for (let k = 0; k < lineComments.length; k++) {
            if (line.startsWith(lineComments[k], i)) { hit = true; break; }
          }
          if (hit) {
            toks.push({ start: i, end: n, cls: 'com' });
            return toks;
          }
        }

        if (block && line.startsWith(block[0], i)) {
          const e = line.indexOf(block[1], i + block[0].length);
          const stop = e === -1 ? n : e + block[1].length;
          toks.push({ start: i, end: stop, cls: 'com' });
          i = stop;
          continue;
        }

        if (template && c === '`') {
          let j = i + 1;
          while (j < n) {
            if (line[j] === '\\') { j += 2; continue; }
            if (line[j] === '`') { j++; break; }
            j++;
          }
          toks.push({ start: i, end: j, cls: 'str' });
          i = j;
          continue;
        }

        if (triple && (line.startsWith('"""', i) || line.startsWith("'''", i))) {
          const q = line.slice(i, i + 3);
          const e = line.indexOf(q, i + 3);
          const stop = e === -1 ? n : e + 3;
          toks.push({ start: i, end: stop, cls: 'str' });
          i = stop;
          continue;
        }

        if (quotes && quotes.indexOf(c) !== -1) {
          if (rustLifetime && c === "'") {
            /* 'a is a lifetime, not a char literal */
            let j = i + 1;
            while (j < n && isIdentPart(line.charCodeAt(j))) j++;
            if (j > i + 1 && (j >= n || line[j] !== "'")) { i++; continue; }
          }
          let j = i + 1;
          while (j < n) {
            if (line[j] === '\\') { j += 2; continue; }
            if (line[j] === c) { j++; break; }
            j++;
          }
          let cls = 'str';
          if (jsonKeys) {
            let p = j;
            while (p < n && (line[p] === ' ' || line[p] === '\t')) p++;
            if (line[p] === ':') cls = 'key';
          }
          toks.push({ start: i, end: j, cls: cls });
          i = j;
          continue;
        }

        if (isDigit(code) || (c === '.' && isDigit(line.charCodeAt(i + 1)))) {
          let j = i + 1;
          while (j < n) {
            const d = line.charCodeAt(j);
            if (isIdentPart(d) || d === 46) j++;
            else break;
          }
          toks.push({ start: i, end: j, cls: 'num' });
          i = j;
          continue;
        }

        if (isIdentStart(code)) {
          let j = i + 1;
          while (j < n && isIdentPart(line.charCodeAt(j))) j++;
          const raw = line.slice(i, j);
          const word = ci ? raw.toLowerCase() : raw;
          let cls = null;

          if (kw && kw.has(word)) cls = 'kw';
          else if (types && types.has(word)) cls = 'type';
          else if (consts && consts.has(word)) cls = 'const';
          else if (builtins && builtins.has(word)) cls = 'builtin';
          else if (i > 0 && line[i - 1] === '.') cls = 'prop';
          else if (atRules && i > 0 && line[i - 1] === '@') cls = 'kw';
          else {
            let k = j;
            while (k < n && line[k] === ' ') k++;
            if (line[k] === '(') cls = 'fn';
            else if (upperTypes && raw.charCodeAt(0) >= 65 && raw.charCodeAt(0) <= 90 && raw.length > 1) cls = 'type';
          }

          if (cls) toks.push({ start: i, end: j, cls: cls });
          i = j;
          continue;
        }

        if (ops && ops.indexOf(c) !== -1) {
          toks.push({ start: i, end: i + 1, cls: 'op' });
          i++;
          continue;
        }

        i++;
      }
      return toks;
    };
  }

  /* HTML / XML / Vue / Svelte */
  function scanMarkup(line) {
    const toks = [];
    const n = line.length;
    let i = 0;

    while (i < n) {
      const lt = line.indexOf('<', i);
      if (lt === -1) break;
      if (line.startsWith('<!--', lt)) {
        const e = line.indexOf('-->', lt + 4);
        const stop = e === -1 ? n : e + 3;
        toks.push({ start: lt, end: stop, cls: 'com' });
        i = stop;
        continue;
      }

      let j = lt + 1;
      let closing = false;
      if (line[j] === '/') { closing = true; j++; }

      let k = j;
      while (k < n) {
        const ch = line.charCodeAt(k);
        if ((ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || isDigit(ch) ||
            ch === 58 || ch === 95 || ch === 45 || (ch === 33 && k === j)) k++;
        else break;
      }

      if (k === j) { i = lt + 1; continue; }

      toks.push({ start: lt, end: k, cls: 'tag' });

      let p = k;
      while (p < n && line[p] !== '>' && !(line[p] === '/' && line[p + 1] === '>')) {
        const c = line[p];
        if (c === '"' || c === "'") {
          let q = p + 1;
          while (q < n) {
            if (line[q] === '\\') { q += 2; continue; }
            if (line[q] === c) { q++; break; }
            q++;
          }
          toks.push({ start: p, end: q, cls: 'str' });
          p = q;
          continue;
        }
        const ch = line.charCodeAt(p);
        if ((ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || ch === 58 || ch === 64 || ch === 95 || ch === 45) {
          let q = p + 1;
          while (q < n && (isIdentPart(line.charCodeAt(q)) || line[q] === ':' || line[q] === '-' || line[q] === '@' || line[q] === '.')) q++;
          toks.push({ start: p, end: q, cls: 'attr' });
          p = q;
          continue;
        }
        p++;
      }
      if (p < n) p += (line[p] === '/' ? 2 : 1);
      i = p;
    }
    return toks;
  }

  /* JSX / TSX — a code scanner with markup regions for tags. */
  function isJSXStart(line, i) {
    const n = line.length;
    let j = i + 1;
    if (j >= n) return false;

    const next = line[j];
    if (next === '>') return true;
    let closing = false;
    if (next === '/') {
      closing = true;
      j++;
      if (line[j] === '>') return true;
    }
    if (!isIdentStart(line.charCodeAt(j))) return false;

    let k = j;
    while (k < n && (isIdentPart(line.charCodeAt(k)) || line[k] === '.' ||
        line[k] === ':' || line[k] === '-')) k++;
    if (k === j) return false;
    if (closing) return true;

    let p = i - 1;
    while (p >= 0 && (line[p] === ' ' || line[p] === '\t')) p--;
    if (p < 0) return true;

    const pc = line[p];
    if ('(={[,?:>!&|;'.indexOf(pc) !== -1) return true;

    if (isIdentPart(line.charCodeAt(p))) {
      let q = p;
      while (q >= 0 && isIdentPart(line.charCodeAt(q))) q--;
      const word = line.slice(q + 1, p + 1);
      return word === 'return' || word === 'yield' || word === 'case' || word === 'default';
    }
    return false;
  }

  function scanBalanced(line, start, open, close) {
    const n = line.length;
    let depth = 0;
    for (let i = start; i < n; i++) {
      const c = line[i];
      if (c === '"' || c === "'" || c === '`') {
        let q = i + 1;
        while (q < n) {
          if (line[q] === '\\') { q += 2; continue; }
          if (line[q] === c) { q++; break; }
          q++;
        }
        i = q - 1;
        continue;
      }
      if (c === open) depth++;
      else if (c === close) {
        depth--;
        if (depth === 0) return i + 1;
      }
    }
    return n;
  }

  function scanExpression(line, from, to, toks, base) {
    if (to <= from) return;
    const sub = base(line.slice(from, to));
    for (let i = 0; i < sub.length; i++) {
      toks.push({ start: sub[i].start + from, end: sub[i].end + from, cls: sub[i].cls });
    }
  }

  function scanJSXTag(line, i, toks, base) {
    const n = line.length;
    let j = i + 1;
    let closing = false;
    if (line[j] === '/') { closing = true; j++; }

    let k = j;
    while (k < n && (isIdentPart(line.charCodeAt(k)) || line[k] === '.' ||
        line[k] === ':' || line[k] === '-')) k++;
    toks.push({ start: i, end: k, cls: 'tag' });
    j = k;

    let selfClosing = false;
    while (j < n) {
      const c = line[j];
      if (c === '>') { j++; break; }
      if (c === '/' && line[j + 1] === '>') { selfClosing = true; j += 2; break; }
      if (c === ' ' || c === '\t') { j++; continue; }
      if (c === '{') {
        const end = scanBalanced(line, j, '{', '}');
        toks.push({ start: j, end: j + 1, cls: 'op' });
        scanExpression(line, j + 1, Math.max(j + 1, end - 1), toks, base);
        if (end > j + 1) toks.push({ start: end - 1, end: end, cls: 'op' });
        j = end;
        continue;
      }
      if (c === '"' || c === "'") {
        let q = j + 1;
        while (q < n) {
          if (line[q] === '\\') { q += 2; continue; }
          if (line[q] === c) { q++; break; }
          q++;
        }
        toks.push({ start: j, end: q, cls: 'str' });
        j = q;
        continue;
      }
      if (c === '=') {
        toks.push({ start: j, end: j + 1, cls: 'op' });
        j++;
        continue;
      }
      if (isIdentStart(line.charCodeAt(j))) {
        let q = j + 1;
        while (q < n && (isIdentPart(line.charCodeAt(q)) || line[q] === '-' ||
            line[q] === ':' || line[q] === '.')) q++;
        toks.push({ start: j, end: q, cls: 'attr' });
        j = q;
        continue;
      }
      j++;
    }
    return { end: j, selfClosing: selfClosing || closing };
  }

  function makeJSX(base) {
    function scanAttributeLine(line, start, toks) {
      const n = line.length;
      let j = start;
      while (j < n) {
        const c = line[j];
        if (c === ' ' || c === '\t') { j++; continue; }
        if (c === '=') {
          toks.push({ start: j, end: j + 1, cls: 'op' });
          j++;
          continue;
        }
        if (c === '"' || c === "'") {
          let q = j + 1;
          while (q < n) {
            if (line[q] === '\\') { q += 2; continue; }
            if (line[q] === c) { q++; break; }
            q++;
          }
          toks.push({ start: j, end: q, cls: 'str' });
          j = q;
          continue;
        }
        if (c === '{') {
          const end = scanBalanced(line, j, '{', '}');
          toks.push({ start: j, end: j + 1, cls: 'op' });
          scanExpression(line, j + 1, Math.max(j + 1, end - 1), toks, base);
          if (end > j + 1) toks.push({ start: end - 1, end: end, cls: 'op' });
          j = end;
          continue;
        }
        if (isIdentStart(line.charCodeAt(j))) {
          let q = j + 1;
          while (q < n && (isIdentPart(line.charCodeAt(q)) || line[q] === '-' ||
              line[q] === ':' || line[q] === '.')) q++;
          toks.push({ start: j, end: q, cls: 'attr' });
          j = q;
          continue;
        }
        j++;
      }
    }

    return function scan(line) {
      const toks = [];
      const n = line.length;

      /* Continuation line of a multi-line opening tag. */
      if (line.indexOf('<') === -1 &&
          /^\s{2,}[A-Za-z_$][\w$:-]*\s*=\s*[{'"']/.test(line)) {
        scanAttributeLine(line, 0, toks);
        return toks;
      }

      let i = 0;
      let seg = 0;
      let plain = false;

      function flush(end) {
        if (end > seg) {
          const sub = base(line.slice(seg, end));
          for (let t = 0; t < sub.length; t++) {
            toks.push({ start: sub[t].start + seg, end: sub[t].end + seg, cls: sub[t].cls });
          }
        }
        seg = end;
      }

      while (i < n) {
        if (plain) {
          if (line[i] === '<' && isJSXStart(line, i)) {
            plain = false;
            flush(i);
            const tag = scanJSXTag(line, i, toks, base);
            i = tag.end;
            seg = i;
            plain = !tag.selfClosing;
          } else if (line[i] === '{') {
            const end = scanBalanced(line, i, '{', '}');
            flush(i);
            toks.push({ start: i, end: i + 1, cls: 'op' });
            scanExpression(line, i + 1, Math.max(i + 1, end - 1), toks, base);
            if (end > i + 1) toks.push({ start: end - 1, end: end, cls: 'op' });
            i = end;
            seg = i;
          } else {
            i++;
          }
          continue;
        }

        if (line[i] === '<' && isJSXStart(line, i)) {
          flush(i);
          const tag = scanJSXTag(line, i, toks, base);
          i = tag.end;
          seg = i;
          plain = !tag.selfClosing;
        } else {
          i++;
        }
      }
      flush(n);
      return toks;
    };
  }

  /* Dockerfile */
  const K_DOCKER = set('from run cmd label maintainer expose env add copy ' +
    'entrypoint volume user workdir arg onbuild stopsignal healthcheck shell as');

  function scanDockerfile(line) {
    const toks = [];
    const n = line.length;
    let i = 0;
    while (i < n && (line[i] === ' ' || line[i] === '\t')) i++;
    if (i >= n) return toks;

    if (line[i] === '#') {
      toks.push({ start: i, end: n, cls: 'com' });
      return toks;
    }

    let j = i;
    while (j < n && /[A-Za-z]/.test(line[j])) j++;
    if (K_DOCKER.has(line.slice(i, j).toLowerCase())) {
      toks.push({ start: i, end: j, cls: 'kw' });
      i = j;
    }

    while (i < n) {
      const c = line[i];
      if (c === ' ' || c === '\t') { i++; continue; }
      if (c === '#' && (line[i - 1] === ' ' || line[i - 1] === '\t')) {
        toks.push({ start: i, end: n, cls: 'com' });
        break;
      }
      if (c === '"' || c === "'") {
        let k = i + 1;
        while (k < n) {
          if (line[k] === '\\') { k += 2; continue; }
          if (line[k] === c) { k++; break; }
          k++;
        }
        toks.push({ start: i, end: k, cls: 'str' });
        i = k;
        continue;
      }
      if (c === '-' && line[i + 1] === '-') {
        let k = i + 2;
        while (k < n && line[k] !== ' ' && line[k] !== '=') k++;
        toks.push({ start: i, end: k, cls: 'attr' });
        i = k;
        continue;
      }
      if (isDigit(line.charCodeAt(i))) {
        let k = i + 1;
        while (k < n && /[0-9a-zA-Z_.-]/.test(line[k])) k++;
        toks.push({ start: i, end: k, cls: 'num' });
        i = k;
        continue;
      }
      if (isIdentStart(line.charCodeAt(i))) {
        let k = i + 1;
        while (k < n && isIdentPart(line.charCodeAt(k))) k++;
        if (line.slice(i, k).toLowerCase() === 'as') {
          toks.push({ start: i, end: k, cls: 'kw' });
        }
        i = k;
        continue;
      }
      i++;
    }
    return toks;
  }

  /* TOML / INI */
  function scanTOML(line) {
    const toks = [];
    const n = line.length;
    let i = 0;
    while (i < n && (line[i] === ' ' || line[i] === '\t')) i++;
    if (i >= n) return toks;

    if (line[i] === '#' || line[i] === ';') {
      toks.push({ start: i, end: n, cls: 'com' });
      return toks;
    }

    if (line[i] === '[') {
      let k = i;
      while (k < n && line[k] !== ']') k++;
      if (k < n) {
        while (k < n && line[k] === ']') k++;
        toks.push({ start: i, end: k, cls: 'head' });
        i = k;
      }
      while (i < n && (line[i] === ' ' || line[i] === '\t')) i++;
      if (line[i] === '#') toks.push({ start: i, end: n, cls: 'com' });
      return toks;
    }

    const km = /^([A-Za-z0-9_.-]+)(\s*=)/.exec(line.slice(i));
    if (km) {
      toks.push({ start: i, end: i + km[1].length, cls: 'key' });
      i += km[0].length;
    }

    while (i < n) {
      const c = line[i];
      if (c === ' ' || c === '\t') { i++; continue; }
      if ((c === '#' || c === ';') && (i === 0 || line[i - 1] === ' ' || line[i - 1] === '\t')) {
        toks.push({ start: i, end: n, cls: 'com' });
        break;
      }
      if (c === '"' || c === "'") {
        let k = i + 1;
        while (k < n) {
          if (line[k] === '\\') { k += 2; continue; }
          if (line[k] === c) { k++; break; }
          k++;
        }
        toks.push({ start: i, end: k, cls: 'str' });
        i = k;
        continue;
      }
      if (isDigit(line.charCodeAt(i)) || (c === '-' && isDigit(line.charCodeAt(i + 1)))) {
        let k = i + 1;
        while (k < n && /[0-9a-zA-Z_.:+-]/.test(line[k])) k++;
        toks.push({ start: i, end: k, cls: 'num' });
        i = k;
        continue;
      }
      if (isIdentStart(line.charCodeAt(i))) {
        let k = i + 1;
        while (k < n && isIdentPart(line.charCodeAt(k))) k++;
        if (/^(true|false|inf|nan)$/i.test(line.slice(i, k))) {
          toks.push({ start: i, end: k, cls: 'const' });
        }
        i = k;
        continue;
      }
      i++;
    }
    return toks;
  }

  /* CSS / SCSS */
  function scanCSS(line) {
    const toks = [];
    const n = line.length;
    let i = 0;
    let braceSeen = false;

    while (i < n) {
      const c = line[i];
      if (c === ' ' || c === '\t') { i++; continue; }

      if (line.startsWith('/*', i)) {
        const e = line.indexOf('*/', i + 2);
        const stop = e === -1 ? n : e + 2;
        toks.push({ start: i, end: stop, cls: 'com' });
        i = stop;
        continue;
      }
      if (c === '"' || c === "'") {
        let j = i + 1;
        while (j < n) {
          if (line[j] === '\\') { j += 2; continue; }
          if (line[j] === c) { j++; break; }
          j++;
        }
        toks.push({ start: i, end: j, cls: 'str' });
        i = j;
        continue;
      }
      if (c === '{') { braceSeen = true; i++; continue; }
      if (c === '}') { braceSeen = false; i++; continue; }

      if (c === '@' || c === '$') {
        let j = i + 1;
        while (j < n && (isIdentPart(line.charCodeAt(j)) || line[j] === '-')) j++;
        toks.push({ start: i, end: j, cls: 'kw' });
        i = j;
        continue;
      }
      if (c === '#') {
        let j = i + 1;
        while (j < n && /[0-9a-fA-F]/.test(line[j])) j++;
        if (j > i + 1) { toks.push({ start: i, end: j, cls: 'num' }); i = j; continue; }
      }
      if (c === '!' && line.startsWith('!important', i)) {
        toks.push({ start: i, end: i + 10, cls: 'kw' });
        i += 10;
        continue;
      }
      if (isDigit(line.charCodeAt(i)) || (c === '-' && isDigit(line.charCodeAt(i + 1)))) {
        let j = i + 1;
        while (j < n && /[0-9a-zA-Z%.]/.test(line[j])) j++;
        toks.push({ start: i, end: j, cls: 'num' });
        i = j;
        continue;
      }
      if (isIdentStart(line.charCodeAt(i)) || c === '-' || c === '.') {
        let j = i + 1;
        while (j < n && (isIdentPart(line.charCodeAt(j)) || line[j] === '-')) j++;
        let k = j;
        while (k < n && (line[k] === ' ' || line[k] === '\t')) k++;
        let cls = null;
        if (!braceSeen && line[k] !== ':') cls = 'tag';
        else if (line[k] === ':') cls = 'attr';
        else if (c === '.') cls = 'fn';
        if (cls) toks.push({ start: i, end: j, cls: cls });
        i = j;
        continue;
      }
      i++;
    }
    return toks;
  }

  /* Markdown — deliberately lightweight */
  function scanMarkdown(line) {
    const toks = [];
    const n = line.length;
    const heading = /^(#{1,6})\s/.exec(line);
    if (heading) {
      toks.push({ start: 0, end: heading[1].length, cls: 'kw' });
      toks.push({ start: heading[1].length, end: n, cls: 'head' });
      return toks;
    }
    if (/^\s*>/.test(line)) {
      toks.push({ start: 0, end: n, cls: 'com' });
      return toks;
    }
    if (/^\s*([-*+]|\d+\.)\s/.test(line)) {
      const m = /^\s*([-*+]|\d+\.)/.exec(line);
      toks.push({ start: m[0].length - m[1].length, end: m[0].length, cls: 'kw' });
    }
    let i = 0;
    while (i < n) {
      if (line[i] === '`') {
        const e = line.indexOf('`', i + 1);
        const stop = e === -1 ? n : e + 1;
        toks.push({ start: i, end: stop, cls: 'code' });
        i = stop;
        continue;
      }
      if (line.startsWith('**', i) || line.startsWith('__', i)) {
        const q = line.slice(i, i + 2);
        const e = line.indexOf(q, i + 2);
        const stop = e === -1 ? n : e + 2;
        toks.push({ start: i, end: stop, cls: 'head' });
        i = stop;
        continue;
      }
      if (line[i] === '[') {
        const close = line.indexOf(']', i);
        if (close !== -1 && line[close + 1] === '(') {
          const end = line.indexOf(')', close + 2);
          if (end !== -1) {
            toks.push({ start: i, end: close + 1, cls: 'link' });
            toks.push({ start: close + 1, end: end + 1, cls: 'prop' });
            i = end + 1;
            continue;
          }
        }
      }
      i++;
    }
    return toks;
  }

  /* YAML — indentation-aware-ish, line based */
  function scanYAML(line) {
    const toks = [];
    const n = line.length;
    let i = 0;
    while (i < n && (line[i] === ' ' || line[i] === '\t')) i++;
    if (i >= n) return toks;

    if (line[i] === '#') {
      toks.push({ start: i, end: n, cls: 'com' });
      return toks;
    }
    if (line.startsWith('---', i) || line.startsWith('...', i)) {
      toks.push({ start: i, end: n, cls: 'com' });
      return toks;
    }

    if (line[i] === '-' && (i + 1 >= n || line[i + 1] === ' ' || line[i + 1] === '\t')) {
      toks.push({ start: i, end: i + 1, cls: 'kw' });
      i++;
      while (i < n && (line[i] === ' ' || line[i] === '\t')) i++;
    }

    const km = /^([A-Za-z0-9_.\/-]+)(\s*:)(?=\s|$)/.exec(line.slice(i));
    if (km) {
      toks.push({ start: i, end: i + km[1].length, cls: 'key' });
      i += km[0].length;
    }

    while (i < n) {
      const c = line[i];
      if (c === ' ' || c === '\t') { i++; continue; }
      if (c === '#' && (i === 0 || line[i - 1] === ' ' || line[i - 1] === '\t')) {
        toks.push({ start: i, end: n, cls: 'com' });
        break;
      }
      if (c === '"' || c === "'") {
        let k = i + 1;
        while (k < n) {
          if (line[k] === '\\') { k += 2; continue; }
          if (line[k] === c) { k++; break; }
          k++;
        }
        toks.push({ start: i, end: k, cls: 'str' });
        i = k;
        continue;
      }
      if (isDigit(line.charCodeAt(i)) || (c === '-' && isDigit(line.charCodeAt(i + 1)))) {
        let k = i + 1;
        while (k < n && /[0-9a-zA-Z_.:+-]/.test(line[k])) k++;
        toks.push({ start: i, end: k, cls: 'num' });
        i = k;
        continue;
      }
      if (isIdentStart(line.charCodeAt(i))) {
        let k = i + 1;
        while (k < n && isIdentPart(line.charCodeAt(k))) k++;
        if (/^(true|false|null|yes|no|on|off|~)$/i.test(line.slice(i, k))) {
          toks.push({ start: i, end: k, cls: 'const' });
        }
        i = k;
        continue;
      }
      i++;
    }
    return toks;
  }

  /* ── language configs ──────────────────────────────────────────────────── */

  const cLike = makeGeneric({
    line: ['//'], block: ['/*', '*/'], quotes: ['"', "'"], template: true,
    ops: '+-*/%=<>!&|^~?:',
    kw: K_JS, types: T_JS, builtins: C_JS, consts: set('true false null undefined NaN Infinity'),
    upperTypes: true
  });

  const generic = {};

  generic.js = cLike;
  generic.ts = cLike;
  generic.jsx = makeJSX(cLike);
  generic.tsx = makeJSX(cLike);

  generic.json = makeGeneric({
    quotes: ['"'], consts: set('true false null'), ops: '{}[]:,', jsonKeys: true
  });

  generic.python = makeGeneric({
    line: ['#'], quotes: ['"', "'"], triple: true, ops: '+-*/%=<>!&|^~?:@',
    kw: K_PY, types: T_PY, builtins: C_PY, consts: set('None True False self cls'),
    upperTypes: true
  });

  generic.go = makeGeneric({
    line: ['//'], block: ['/*', '*/'], quotes: ['"', "'", '`'], ops: '+-*/%=<>!&|^~:',
    kw: K_GO, types: T_GO, builtins: C_GO, consts: set('nil true false iota')
  });

  generic.rust = makeGeneric({
    line: ['//'], block: ['/*', '*/'], quotes: ['"'], ops: '+-*/%=<>!&|^~?:',
    kw: K_RS, types: T_RS, builtins: C_RS, consts: set('true false'),
    rustLifetime: true, upperTypes: true
  });

  generic.java = makeGeneric({
    line: ['//'], block: ['/*', '*/'], quotes: ['"', "'"], ops: '+-*/%=<>!&|^~?:',
    kw: K_JAVA, types: T_JAVA, consts: set('true false null'), upperTypes: true
  });

  generic.c = makeGeneric({
    line: ['//'], block: ['/*', '*/'], quotes: ['"', "'"], ops: '+-*/%=<>!&|^~?:',
    kw: K_C, types: T_C, consts: set('true false NULL nullptr'), upperTypes: true, preproc: true
  });

  generic.cpp = generic.c;

  generic.csharp = makeGeneric({
    line: ['//'], block: ['/*', '*/'], quotes: ['"', "'"], ops: '+-*/%=<>!&|^~?:',
    kw: K_CS, types: T_JAVA, consts: set('true false null'), upperTypes: true, preproc: true
  });

  generic.kotlin = makeGeneric({
    line: ['//'], block: ['/*', '*/'], quotes: ['"', "'"], ops: '+-*/%=<>!&|^~?:',
    kw: K_KT, consts: set('true false null'), upperTypes: true
  });

  generic.swift = makeGeneric({
    line: ['//'], block: ['/*', '*/'], quotes: ['"'], ops: '+-*/%=<>!&|^~?:',
    kw: K_SWIFT, consts: set('true false nil'), upperTypes: true
  });

  generic.ruby = makeGeneric({
    line: ['#'], quotes: ['"', "'"], ops: '+-*/%=<>!&|^~?:',
    kw: K_RB, consts: set('true false nil self'), upperTypes: true
  });

  generic.php = makeGeneric({
    line: ['//', '#'], block: ['/*', '*/'], quotes: ['"', "'"], ops: '+-*/%=<>!&|^~?:.',
    kw: K_PHP, consts: set('true false null'), upperTypes: true
  });

  generic.shell = makeGeneric({
    line: ['#'], quotes: ['"', "'"], ops: '|&;<>()$',
    kw: K_SH, consts: set('true false')
  });

  generic.sql = makeGeneric({
    line: ['--'], block: ['/*', '*/'], quotes: ["'", '"'], ops: '+-*/%=<>!|',
    kw: K_SQL, ci: true, upperTypes: true
  });

  generic.lua = makeGeneric({
    line: ['--'], block: ['--[[', ']]'], quotes: ['"', "'"], ops: '+-*/%=<>~^#',
    kw: K_LUA, consts: set('true false nil'), upperTypes: true
  });

  generic.css = scanCSS;
  generic.scss = scanCSS;
  generic.less = scanCSS;

  generic.html = scanMarkup;
  generic.xml = scanMarkup;
  generic.svg = scanMarkup;
  generic.vue = scanMarkup;
  generic.svelte = scanMarkup;

  generic.markdown = scanMarkdown;
  generic.yaml = scanYAML;

  generic.toml = scanTOML;
  generic.ini = scanTOML;
  generic.conf = scanTOML;
  generic.docker = scanDockerfile;
  generic.make = makeGeneric({ line: ['#'], quotes: ['"', "'"], ops: '$', kw: K_SH });

  const EXT = {
    js: 'js', mjs: 'js', cjs: 'js', jsx: 'jsx',
    ts: 'ts', tsx: 'tsx', mts: 'ts', cts: 'ts',
    json: 'json', jsonc: 'json', json5: 'json',
    py: 'python', pyi: 'python', pyw: 'python',
    go: 'go',
    rs: 'rust',
    java: 'java',
    c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp', hxx: 'cpp',
    cs: 'csharp',
    kt: 'kotlin', kts: 'kotlin',
    swift: 'swift',
    rb: 'ruby', rake: 'ruby', gemspec: 'ruby',
    php: 'php',
    sh: 'shell', bash: 'shell', zsh: 'shell', fish: 'shell', ksh: 'shell',
    sql: 'sql',
    lua: 'lua',
    css: 'css', scss: 'scss', sass: 'scss', less: 'less',
    html: 'html', htm: 'html', xhtml: 'html', vue: 'vue', svelte: 'svelte',
    xml: 'xml', svg: 'svg', xsl: 'xml', plist: 'xml',
    md: 'markdown', markdown: 'markdown', mdx: 'markdown',
    yml: 'yaml', yaml: 'yaml',
    toml: 'toml', ini: 'ini', cfg: 'ini', conf: 'conf', properties: 'ini', env: 'ini',
    dockerfile: 'docker',
    mk: 'make', makefile: 'make',
    diff: 'diff', patch: 'diff'
  };

  const SPECIAL_NAMES = {
    dockerfile: 'docker',
    makefile: 'make',
    gnumakefile: 'make',
    'cmakelists.txt': 'conf',
    '.gitignore': 'conf',
    '.dockerignore': 'conf',
    '.npmrc': 'conf',
    '.editorconfig': 'ini',
    'package.json': 'json',
    'tsconfig.json': 'json'
  };

  function detect(path) {
    if (!path) return 'text';
    const clean = path.replace(/[?#].*$/, '');
    const base = clean.slice(clean.lastIndexOf('/') + 1).toLowerCase();
    if (SPECIAL_NAMES[base]) return SPECIAL_NAMES[base];
    if (base.startsWith('dockerfile.')) return 'docker';
    const dot = base.lastIndexOf('.');
    if (dot === -1) return 'text';
    return EXT[base.slice(dot + 1)] || 'text';
  }

  /* ── token cache ───────────────────────────────────────────────────────── */

  const cache = new Map();
  const CACHE_MAX = 4000;

  function tokenize(line, lang) {
    if (!lang || lang === 'text' || lang === 'diff' || !generic[lang]) return EMPTY;
    if (line.length > 6000) return EMPTY;

    const key = lang + '\u0000' + line;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;

    const toks = generic[lang](line);
    if (cache.size >= CACHE_MAX) cache.clear();
    cache.set(key, toks);
    return toks;
  }

  const EMPTY = [];

  /* ── painting ──────────────────────────────────────────────────────────── */

  /**
   * paint(text, lang, overlays)
   *   overlays: optional array of { start, end, cls: 'iw' | 'hit' | 'cur' }
   * Returns escaped HTML with syntax spans and diff/search overlays.
   */
  function paint(text, lang, overlays) {
    const n = text.length;
    if (!n) return '';

    const toks = tokenize(text, lang);
    const hasOv = overlays && overlays.length;

    if (!toks.length && !hasOv) return escapeHtml(text);

    /* token class per char */
    const ids = new Uint8Array(n);
    for (let t = 0; t < toks.length; t++) {
      const tok = toks[t];
      const id = CLASS_ID[tok.cls] || 0;
      if (id) ids.fill(id, tok.start, tok.end);
    }

    /* overlay class per char */
    let ov = null;
    if (hasOv) {
      ov = new Uint8Array(n);
      for (let o = 0; o < overlays.length; o++) {
        const oo = overlays[o];
        const val = oo.cls === 'cur' ? 3 : oo.cls === 'hit' ? 2 : 1;
        for (let i = oo.start; i < oo.end && i < n; i++) {
          if (val > ov[i]) ov[i] = val;
        }
      }
    }

    let out = '';
    let i = 0;
    while (i < n) {
      const id = ids[i];
      const o = ov ? ov[i] : 0;
      let j = i + 1;
      while (j < n && ids[j] === id && (!ov || ov[j] === o)) j++;

      const chunk = escapeHtml(text.slice(i, j));
      if (!id && !o) {
        out += chunk;
      } else {
        let cls = '';
        if (id) cls = 'tok-' + CLASSES[id];
        if (o === 1) cls += (cls ? ' ' : '') + 'iw';
        else if (o === 2) cls += (cls ? ' ' : '') + 'hit';
        else if (o === 3) cls += (cls ? ' ' : '') + 'hit cur';
        out += '<span class="' + cls + '">' + chunk + '</span>';
      }
      i = j;
    }
    return out;
  }

  PD.highlight = {
    detect: detect,
    paint: paint,
    tokenize: tokenize,
    escapeHtml: escapeHtml
  };
})(window.PD = window.PD || {});
