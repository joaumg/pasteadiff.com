/* ==========================================================================
   pasteadiff — word-level diff for paired -/+ lines.
   Tokenises both lines, runs an LCS, and returns the character ranges that
   actually changed on each side. Deliberately conservative: if the two lines
   are too different, it returns null and the row keeps its plain tint.
   ========================================================================== */

(function (PD) {
  'use strict';

  const TOKEN_RE = /[A-Za-z0-9_$]+|\s+|[^\sA-Za-z0-9_$]/g;
  const MAX_CELLS = 60000;      /* DP budget per line pair */
  const MAX_TOKENS = 900;       /* skip enormous lines */
  const MAX_CHANGED = 0.78;     /* above this, whole-line tint is enough */

  function tokenize(s) {
    const out = [];
    TOKEN_RE.lastIndex = 0;
    let m;
    while ((m = TOKEN_RE.exec(s)) !== null) {
      out.push({ s: m[0], start: m.index, end: m.index + m[0].length });
    }
    return out;
  }

  /* Marks which tokens changed on each side. */
  function marks(a, b) {
    const n = a.length;
    const m = b.length;
    const A = new Uint8Array(n);
    const B = new Uint8Array(m);
    const w = m + 1;
    const dp = new Int32Array((n + 1) * w);

    for (let i = n - 1; i >= 0; i--) {
      const row = i * w;
      const next = row + w;
      for (let j = m - 1; j >= 0; j--) {
        if (a[i].s === b[j].s) dp[row + j] = dp[next + j + 1] + 1;
        else {
          const down = dp[next + j];
          const right = dp[row + j + 1];
          dp[row + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[i].s === b[j].s) { i++; j++; }
      else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) { A[i++] = 1; }
      else { B[j++] = 1; }
    }
    while (i < n) A[i++] = 1;
    while (j < m) B[j++] = 1;

    return [A, B];
  }

  function rangesFrom(tokens, flags) {
    const ranges = [];
    let start = -1;
    let end = -1;
    for (let i = 0; i < tokens.length; i++) {
      if (flags[i]) {
        if (start === -1) { start = tokens[i].start; end = tokens[i].end; }
        else if (tokens[i].start <= end) end = tokens[i].end;
        else { ranges.push({ start: start, end: end }); start = tokens[i].start; end = tokens[i].end; }
      }
    }
    if (start !== -1) ranges.push({ start: start, end: end });
    return ranges;
  }

  function changedChars(ranges) {
    let n = 0;
    for (let i = 0; i < ranges.length; i++) n += ranges[i].end - ranges[i].start;
    return n;
  }

  function onlyWhitespace(s, ranges) {
    for (let r = 0; r < ranges.length; r++) {
      for (let i = ranges[r].start; i < ranges[r].end; i++) {
        const c = s.charCodeAt(i);
        if (c !== 32 && c !== 9) return false;
      }
    }
    return true;
  }

  /**
   * Pair a removed and an added line.
   * @returns {null | [rangesA, rangesB]} character ranges (intraline highlights)
   */
  function pair(a, b) {
    if (a === b) return null;
    if (a.length > 4000 || b.length > 4000) return null;

    const ta = tokenize(a);
    const tb = tokenize(b);
    if (!ta.length || !tb.length) return null;
    if (ta.length > MAX_TOKENS || tb.length > MAX_TOKENS) return null;

    /* Trim the common prefix/suffix first: it keeps the DP tiny for the
       overwhelmingly common "one word changed" case. */
    let p = 0;
    while (p < ta.length && p < tb.length && ta[p].s === tb[p].s) p++;

    let s = 0;
    while (s < ta.length - p && s < tb.length - p &&
           ta[ta.length - 1 - s].s === tb[tb.length - 1 - s].s) s++;

    const ma = ta.slice(p, ta.length - s);
    const mb = tb.slice(p, tb.length - s);

    if (!ma.length && !mb.length) return null;

    let flagsA;
    let flagsB;

    if (!ma.length) {
      flagsA = new Uint8Array(0);
      flagsB = new Uint8Array(mb.length).fill(1);
    } else if (!mb.length) {
      flagsB = new Uint8Array(0);
      flagsA = new Uint8Array(ma.length).fill(1);
    } else if (ma.length * mb.length > MAX_CELLS) {
      /* Too big to align precisely: mark the whole differing middle. */
      flagsA = new Uint8Array(ma.length).fill(1);
      flagsB = new Uint8Array(mb.length).fill(1);
    } else {
      const res = marks(ma, mb);
      flagsA = res[0];
      flagsB = res[1];
    }

    const ra = rangesFrom(ma, flagsA);
    const rb = rangesFrom(mb, flagsB);
    if (!ra.length && !rb.length) return null;

    if (onlyWhitespace(a, ra) && onlyWhitespace(b, rb)) return null;

    if (changedChars(ra) > a.length * MAX_CHANGED &&
        changedChars(rb) > b.length * MAX_CHANGED) return null;

    return [ra, rb];
  }

  /* Cache the last N pairs by content, since paired rows are re-rendered
     constantly during scrolling. */
  const cache = new Map();
  const CACHE_MAX = 1200;

  function pairCached(a, b) {
    const key = a.length + '\u0001' + a + '\u0002' + b;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const res = pair(a, b);
    if (cache.size >= CACHE_MAX) cache.clear();
    cache.set(key, res);
    return res;
  }

  PD.worddiff = { pair: pairCached, raw: pair };
})(window.PD = window.PD || {});
