/* ==========================================================================
   pasteadiff — syntax-aware (structural) diff.

   Instead of comparing lines word by word, this tokenises both sides of a
   hunk with a language-aware lexer, drops all whitespace, and aligns the two
   token streams across the whole hunk with an LCS. Strings and comments are
   single tokens, so punctuation inside them can't confuse the alignment.

   Consequences:
     - pure reformatting produces zero changed tokens (flagged as formatting)
     - wrappers only highlight the wrapper tokens
     - renamed identifiers align with their counterparts instead of becoming
       unrelated add/del runs
     - tokens that moved across lines are still matched

   This is a lexical/token tree approximation — not a full AST parser — but it
   gets most of the "syntax aware" behaviour without shipping grammars.
   ========================================================================== */

(function (PD) {
  'use strict';

  const MAX_LINES = 1500;
  const MAX_TOKENS = 12000;
  const MAX_CELLS = 250000;

  /* ── language lexer config ────────────────────────────────────────────── */

  const C_LIKE = { line: ['//'], block: ['/*', '*/'], quotes: ['"', "'"], template: true, triple: false };
  const HASH = { line: ['#'], block: null, quotes: ['"', "'"], template: false, triple: false };
  const SQL = { line: ['--'], block: ['/*', '*/'], quotes: ["'", '"'], template: false, triple: false };
  const MARKUP = { line: [], block: ['<!--', '-->'], quotes: ['"', "'"], template: false, triple: false };

  function config(lang) {
    switch (lang) {
      case 'python':
        return { line: ['#'], block: null, quotes: ['"', "'"], template: false, triple: true };
      case 'ruby':
        return { line: ['#'], block: null, quotes: ['"', "'"], template: false, triple: false };
      case 'php':
        return { line: ['//', '#'], block: ['/*', '*/'], quotes: ['"', "'"], template: false, triple: false };
      case 'shell': case 'yaml': case 'toml': case 'conf': case 'docker': case 'make':
        return HASH;
      case 'ini':
        return { line: ['#', ';'], block: null, quotes: ['"', "'"], template: false, triple: false };
      case 'sql':
        return SQL;
      case 'lua':
        return { line: ['--'], block: ['--[[', ']]'], quotes: ['"', "'"], template: false, triple: false };
      case 'rust':
        /* apostrophes are lifetimes in Rust; skipping them avoids swallowing lines */
        return { line: ['//'], block: ['/*', '*/'], quotes: ['"'], template: false, triple: false };
      case 'json':
        return { line: [], block: null, quotes: ['"'], template: false, triple: false };
      case 'css': case 'scss': case 'less':
        return { line: [], block: ['/*', '*/'], quotes: ['"', "'"], template: false, triple: false };
      case 'html': case 'xml': case 'svg': case 'vue': case 'svelte':
        return MARKUP;
      case 'markdown': case 'text': case 'diff':
        return { line: [], block: null, quotes: [], template: false, triple: false };
      default:
        return C_LIKE;
    }
  }

  /* ── lexer ────────────────────────────────────────────────────────────── */

  function isDigit(c) { return c >= 48 && c <= 57; }
  function isIdentStart(c) {
    return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
  }
  function isIdentChar(c) {
    return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) ||
      (c >= 48 && c <= 57) || c === 95 || c === 36;
  }

  function lex(lines, cfg) {
    const toks = [];
    let blockEnd = null;
    let multiEnd = null;

    function push(ln, src, a, b, kind) {
      const text = src.slice(a, b);
      toks.push({
        line: ln,
        start: a,
        end: b,
        kind: kind,
        text: text,
        state: 'match',
        key: kind + '\u0000' + text
      });
    }

    for (let ln = 0; ln < lines.length; ln++) {
      const src = lines[ln];
      let i = 0;

      while (i < src.length) {
        const c = src[i];

        if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }

        if (blockEnd !== null) {
          const at = src.indexOf(blockEnd, i);
          if (at === -1) { push(ln, src, i, src.length, 'comment'); i = src.length; }
          else {
            push(ln, src, i, at + blockEnd.length, 'comment');
            i = at + blockEnd.length;
            blockEnd = null;
          }
          continue;
        }

        if (multiEnd !== null) {
          const at = src.indexOf(multiEnd, i);
          if (at === -1) { push(ln, src, i, src.length, 'str'); i = src.length; }
          else {
            push(ln, src, i, at + multiEnd.length, 'str');
            i = at + multiEnd.length;
            multiEnd = null;
          }
          continue;
        }

        let lineComment = false;
        for (let k = 0; k < cfg.line.length; k++) {
          if (src.startsWith(cfg.line[k], i)) {
            push(ln, src, i, src.length, 'comment');
            i = src.length;
            lineComment = true;
            break;
          }
        }
        if (lineComment) continue;

        if (cfg.block && src.startsWith(cfg.block[0], i)) {
          const at = src.indexOf(cfg.block[1], i + cfg.block[0].length);
          if (at === -1) {
            push(ln, src, i, src.length, 'comment');
            blockEnd = cfg.block[1];
            i = src.length;
          } else {
            push(ln, src, i, at + cfg.block[1].length, 'comment');
            i = at + cfg.block[1].length;
          }
          continue;
        }

        if (cfg.triple && (src.startsWith('"""', i) || src.startsWith("'''", i))) {
          const q = src.slice(i, i + 3);
          const at = src.indexOf(q, i + 3);
          if (at === -1) {
            push(ln, src, i, src.length, 'str');
            multiEnd = q;
            i = src.length;
          } else {
            push(ln, src, i, at + 3, 'str');
            i = at + 3;
          }
          continue;
        }

        if (cfg.template && c === '`') {
          let j = i + 1;
          let closed = false;
          while (j < src.length) {
            if (src[j] === '\\') { j += 2; continue; }
            if (src[j] === '`') { j++; closed = true; break; }
            j++;
          }
          if (closed) { push(ln, src, i, j, 'str'); i = j; }
          else {
            push(ln, src, i, src.length, 'str');
            multiEnd = '`';
            i = src.length;
          }
          continue;
        }

        if (cfg.quotes.indexOf(c) !== -1) {
          let j = i + 1;
          while (j < src.length) {
            if (src[j] === '\\') { j += 2; continue; }
            if (src[j] === c) { j++; break; }
            j++;
          }
          push(ln, src, i, j, 'str');
          i = j;
          continue;
        }

        const code = src.charCodeAt(i);
        if (isDigit(code)) {
          let j = i + 1;
          while (j < src.length && (isIdentChar(src.charCodeAt(j)) || src[j] === '.')) j++;
          push(ln, src, i, j, 'num');
          i = j;
          continue;
        }

        if (isIdentStart(code)) {
          let j = i + 1;
          while (j < src.length && isIdentChar(src.charCodeAt(j))) j++;
          push(ln, src, i, j, 'ident');
          i = j;
          continue;
        }

        push(ln, src, i, i + 1, 'punct');
        i++;
      }
    }

    return toks;
  }

  /* ── LCS ──────────────────────────────────────────────────────────────── */

  function greedy(A, B, a0, a1, b0, b1, out) {
    const map = new Map();
    for (let j = b0; j < b1; j++) {
      const k = B[j].key;
      let arr = map.get(k);
      if (!arr) map.set(k, arr = []);
      arr.push(j);
    }

    let last = b0 - 1;
    for (let i = a0; i < a1; i++) {
      const arr = map.get(A[i].key);
      if (!arr) continue;
      let lo = 0;
      let hi = arr.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (arr[mid] <= last) lo = mid + 1;
        else hi = mid;
      }
      if (lo < arr.length) {
        out.push([i, arr[lo]]);
        last = arr[lo];
      }
    }
  }

  function compatible(a, b) {
    if (a === b) return true;
    return a !== 'punct' && b !== 'punct';
  }

  function pairRun(A, B, a0, a1, b0, b1) {
    const n = Math.min(a1 - a0, b1 - b0);

    for (let k = 0; k < n; k++) {
      const a = A[a0 + k];
      const b = B[b0 + k];
      if (a.key === b.key) continue;
      if (compatible(a.kind, b.kind)) {
        a.state = 'changed';
        b.state = 'changed';
      } else {
        a.state = 'del';
        b.state = 'add';
      }
    }
    for (let k = n; k < a1 - a0; k++) A[a0 + k].state = 'del';
    for (let k = n; k < b1 - b0; k++) B[b0 + k].state = 'add';
  }

  function mergeRanges(list) {
    list.sort(function (a, b) { return a.start - b.start; });
    const out = [list[0]];
    for (let i = 1; i < list.length; i++) {
      const prev = out[out.length - 1];
      if (list[i].start <= prev.end) {
        if (list[i].end > prev.end) prev.end = list[i].end;
      } else {
        out.push(list[i]);
      }
    }
    return out;
  }

  function collect(tokens, count) {
    const out = new Array(count);
    for (let i = 0; i < count; i++) out[i] = null;

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.state === 'match') continue;
      let list = out[t.line];
      if (!list) list = out[t.line] = [];
      list.push({ start: t.start, end: t.end });
    }

    for (let i = 0; i < count; i++) {
      if (out[i]) out[i] = mergeRanges(out[i]);
    }
    return out;
  }

  function fallback() {
    return { fallback: true, old: [], new: [], changed: 0, formattingOnly: false };
  }

  /* ── public: diff two arrays of lines ─────────────────────────────────── */

  function diffLines(oldLines, newLines, lang) {
    if (oldLines.length + newLines.length > MAX_LINES) return fallback();

    const cfg = config(lang);
    const A = lex(oldLines, cfg);
    const B = lex(newLines, cfg);

    if (A.length + B.length > MAX_TOKENS) return fallback();

    const n = A.length;
    const m = B.length;

    let p = 0;
    while (p < n && p < m && A[p].key === B[p].key) p++;

    let s = 0;
    while (s < n - p && s < m - p && A[n - 1 - s].key === B[m - 1 - s].key) s++;

    const aEnd = n - s;
    const bEnd = m - s;
    const pairs = [];

    if (p < aEnd && p < bEnd) {
      const an = aEnd - p;
      const bn = bEnd - p;

      if (an * bn <= MAX_CELLS) {
        const w = bn + 1;
        const dp = new Int32Array((an + 1) * w);
        for (let i = an - 1; i >= 0; i--) {
          const row = i * w;
          const next = row + w;
          for (let j = bn - 1; j >= 0; j--) {
            const down = dp[next + j];
            const right = dp[row + j + 1];
            dp[row + j] = A[p + i].key === B[p + j].key
              ? dp[next + j + 1] + 1
              : (down >= right ? down : right);
          }
        }
        let i = 0;
        let j = 0;
        while (i < an && j < bn) {
          if (A[p + i].key === B[p + j].key) {
            pairs.push([p + i, p + j]);
            i++;
            j++;
          } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) {
            i++;
          } else {
            j++;
          }
        }
      } else {
        greedy(A, B, p, aEnd, p, bEnd, pairs);
      }
    }

    let ai = p;
    let bi = p;
    for (let k = 0; k < pairs.length; k++) {
      pairRun(A, B, ai, pairs[k][0], bi, pairs[k][1]);
      ai = pairs[k][0] + 1;
      bi = pairs[k][1] + 1;
    }
    pairRun(A, B, ai, aEnd, bi, bEnd);

    let changed = 0;
    for (let i = 0; i < A.length; i++) if (A[i].state !== 'match') changed++;
    for (let i = 0; i < B.length; i++) if (B[i].state !== 'match') changed++;

    const oldCounts = new Uint32Array(oldLines.length);
    for (let i = 0; i < A.length; i++) oldCounts[A[i].line]++;
    const newCounts = new Uint32Array(newLines.length);
    for (let i = 0; i < B.length; i++) newCounts[B[i].line]++;

    return {
      old: collect(A, oldLines.length),
      new: collect(B, newLines.length),
      oldCounts: oldCounts,
      newCounts: newCounts,
      changed: changed,
      formattingOnly: false,
      fallback: false
    };
  }

  /* ── public: attach structural ranges to a parsed hunk ────────────────── */

  function ensureHunk(hunk, lang) {
    if (hunk._sx) return hunk._sx;

    const oldLines = [];
    const newLines = [];
    let hasDiff = false;

    for (let i = 0; i < hunk.lines.length; i++) {
      const l = hunk.lines[i];
      if (l.t !== '+') oldLines.push(l.s);
      if (l.t !== '-') newLines.push(l.s);
      if (l.t !== ' ') hasDiff = true;
    }

    const res = diffLines(oldLines, newLines, lang || 'text');
    res.formattingOnly = !res.fallback && hasDiff && res.changed === 0;
    hunk._sx = res;

    if (res.fallback) {
      for (let i = 0; i < hunk.lines.length; i++) {
        hunk.lines[i]._sr = undefined;
        hunk.lines[i]._sfmt = false;
      }
      return res;
    }

    let oi = 0;
    let ni = 0;
    for (let i = 0; i < hunk.lines.length; i++) {
      const l = hunk.lines[i];
      l._sr = null;
      l._sfmt = false;
      if (l.t === ' ') {
        oi++;
        ni++;
      } else if (l.t === '-') {
        const idx = oi++;
        l._sr = res.old[idx] || null;
        l._sfmt = !l._sr && (res.oldCounts[idx] > 0 || res.formattingOnly);
      } else {
        const idx = ni++;
        l._sr = res.new[idx] || null;
        l._sfmt = !l._sr && (res.newCounts[idx] > 0 || res.formattingOnly);
      }
    }

    return res;
  }

  PD.structure = {
    diffLines: diffLines,
    ensureHunk: ensureHunk,
    lex: lex,
    config: config
  };
})(window.PD = window.PD || {});
