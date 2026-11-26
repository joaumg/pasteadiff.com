/* ==========================================================================
   pasteadiff — git / unified diff parser.
   Single pass, no DOM, no dependencies. Produces a compact model the viewer
   can render incrementally.
   ========================================================================== */

(function (PD) {
  'use strict';

  const HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;

  /* ── text helpers ──────────────────────────────────────────────────────── */

  function splitLines(text) {
    const lines = [];
    let start = 0;
    const n = text.length;
    for (let i = 0; i < n; i++) {
      if (text.charCodeAt(i) === 10) {
        let end = i;
        if (end > start && text.charCodeAt(end - 1) === 13) end--;
        lines.push(text.slice(start, end));
        start = i + 1;
      }
    }
    if (start < n) {
      let end = n;
      if (end > start && text.charCodeAt(end - 1) === 13) end--;
      lines.push(text.slice(start, end));
    }
    return lines;
  }

  function unquote(s) {
    if (s.length < 2 || s[0] !== '"') return s;
    if (s[s.length - 1] !== '"') return s;
    return s.slice(1, -1).replace(/\\(.)/g, function (_, c) {
      switch (c) {
        case 'n': return '\n';
        case 't': return '\t';
        case 'r': return '\r';
        case '"': return '"';
        case '\\': return '\\';
        default: return c;
      }
    });
  }

  /* Split the two paths in `diff --git <a> <b>` (quoted or not). */
  function splitGitPaths(rest) {
    const out = [];
    let i = 0;
    const n = rest.length;

    while (out.length < 2 && i < n) {
      while (i < n && rest[i] === ' ') i++;
      if (i >= n) break;

      if (rest[i] === '"') {
        let j = i + 1;
        let buf = '';
        while (j < n) {
          const c = rest[j];
          if (c === '\\') {
            const nx = rest[j + 1];
            if (nx === undefined) { j++; break; }
            if (nx >= '0' && nx <= '7') {
              let oct = '';
              let k = j + 1;
              for (let q = 0; q < 3 && k < n && rest[k] >= '0' && rest[k] <= '7'; q++, k++) {
                oct += rest[k];
              }
              buf += String.fromCharCode(parseInt(oct, 8));
              j = k;
              continue;
            }
            if (nx === 'n') buf += '\n';
            else if (nx === 't') buf += '\t';
            else if (nx === 'r') buf += '\r';
            else buf += nx;
            j += 2;
            continue;
          }
          if (c === '"') { j++; break; }
          buf += c;
          j++;
        }
        out.push(buf);
        i = j;
      } else {
        let j = i;
        while (j < n && rest[j] !== ' ') j++;
        out.push(rest.slice(i, j));
        i = j;
      }
    }
    return out;
  }

  function cleanPath(p) {
    if (!p) return null;
    p = p.replace(/\r$/, '');
    const tab = p.indexOf('\t');
    if (tab !== -1) p = p.slice(0, tab);
    p = p.trim();
    if (p === '/dev/null' || p === 'null') return null;
    p = unquote(p);
    if (p.startsWith('a/') || p.startsWith('b/')) {
      /* only strip the diff prefix when it is followed by a slash */
      p = p.slice(2);
    }
    return p || null;
  }

  function displayLen(s) {
    let width = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c === 9) width += 4 - (width % 4);
      else if (c > 0x2e80) width += 2;
      else width++;
    }
    return width;
  }

  /* ── parser ────────────────────────────────────────────────────────────── */

  function parse(text) {
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now();

    /* Strip ANSI colour codes — plenty of people paste a coloured terminal diff. */
    if (text.indexOf('\u001b') !== -1) {
      text = text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '');
    }

    const lines = splitLines(text);

    const files = [];
    let file = null;
    let hunk = null;
    let oldNo = 0;
    let newNo = 0;

    let stats = {
      additions: 0, deletions: 0, hunks: 0, totalLines: 0, maxLine: 0, maxChars: 0
    };

    function pushFile() {
      const f = {
        id: files.length,
        oldPath: null,
        newPath: null,
        meta: [],
        hunks: [],
        additions: 0,
        deletions: 0,
        binary: false,
        oldMode: null,
        newMode: null,
        similarity: null,
        renamedFrom: null,
        renamedTo: null,
        copiedFrom: null,
        status: 'modified',
        lang: 'text',
        path: 'diff',
        dir: '',
        base: 'diff',
        displayFrom: null,
        displayTo: null,
        collapsed: false
      };
      files.push(f);
      return f;
    }

    function finishHunk() {
      if (hunk) hunk = null;
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      /* ── inside a hunk ─────────────────────────────────────────────── */
      if (hunk) {
        if (line.charCodeAt(0) === 92) {          /* \ No newline at end of file */
          const prev = hunk.lines[hunk.lines.length - 1];
          if (prev) prev.noEol = true;
          continue;
        }

        if (hunk.oldLeft > 0 || hunk.newLeft > 0) {
          const c = line.charCodeAt(0);
          if (c === 43) {                          /* + */
            const body = line.slice(1);
            hunk.lines.push({ t: '+', o: 0, n: newNo++, s: body });
            hunk.newLeft--;
            file.additions++;
            stats.additions++;
            stats.totalLines++;
            if (newNo - 1 > stats.maxLine) stats.maxLine = newNo - 1;
            const w = displayLen(body);
            if (w > stats.maxChars) stats.maxChars = w;
            continue;
          }
          if (c === 45) {                          /* - */
            const body = line.slice(1);
            hunk.lines.push({ t: '-', o: oldNo++, n: 0, s: body });
            hunk.oldLeft--;
            file.deletions++;
            stats.deletions++;
            stats.totalLines++;
            if (oldNo - 1 > stats.maxLine) stats.maxLine = oldNo - 1;
            const w = displayLen(body);
            if (w > stats.maxChars) stats.maxChars = w;
            continue;
          }
          if (c === 32) {                          /* ' ' */
            const body = line.slice(1);
            hunk.lines.push({ t: ' ', o: oldNo++, n: newNo++, s: body });
            hunk.oldLeft--;
            hunk.newLeft--;
            stats.totalLines++;
            if (newNo - 1 > stats.maxLine) stats.maxLine = newNo - 1;
            const w = displayLen(body);
            if (w > stats.maxChars) stats.maxChars = w;
            continue;
          }
        }

        /* counts exhausted or the line is not part of the hunk */
        hunk = null;
      }

      if (!line) continue;

      /* ── new file (git) ────────────────────────────────────────────── */
      if (line.charCodeAt(0) === 100 && line.startsWith('diff --git ')) {
        const paths = splitGitPaths(line.slice(11));
        file = pushFile();
        if (paths.length >= 2) {
          file.oldPath = cleanPath(paths[0]);
          file.newPath = cleanPath(paths[1]);
        } else if (paths.length === 1) {
          file.newPath = cleanPath(paths[0]);
        }
        continue;
      }

      if (line.startsWith('diff --cc ') || line.startsWith('diff --combined ')) {
        /* combined merges: we can't represent them faithfully, but don't
           swallow the rest of the input either */
        file = pushFile();
        file.binary = true;
        file.meta.push('combined diff');
        continue;
      }

      /* ── file headers ──────────────────────────────────────────────── */
      if (line.charCodeAt(0) === 45 && line.startsWith('--- ') &&
          i + 1 < lines.length && lines[i + 1].startsWith('+++ ')) {
        if (!file || file.hunks.length || file.oldPath || file.newPath) {
          if (!file || file.hunks.length) file = pushFile();
        }
        const a = cleanPath(line.slice(4));
        const b = cleanPath(lines[i + 1].slice(4));
        if (a === null) file.status = 'added';
        if (b === null) file.status = 'deleted';
        file.oldPath = a;
        file.newPath = b;
        i++;
        continue;
      }

      if (!file) {
        /* plain unified diff with no `diff --git` marker */
        if (HUNK_RE.test(line)) {
          file = pushFile();
        } else if (line.startsWith('--- ') && i + 1 < lines.length &&
                   lines[i + 1].startsWith('+++ ')) {
          file = pushFile();
        } else {
          continue;
        }
      }

      const c0 = line.charCodeAt(0);

      /* ── metadata ──────────────────────────────────────────────────── */
      if (c0 === 115 && line.startsWith('similarity index ')) {          /* s */
        file.similarity = line.slice(17).replace('%', '').trim();
        continue;
      }
      if (c0 === 111 && line.startsWith('old mode ')) {                  /* o */
        file.oldMode = line.slice(9).trim();
        continue;
      }
      if (c0 === 110 && line.startsWith('new mode ')) {                  /* n */
        file.newMode = line.slice(9).trim();
        continue;
      }
      if (c0 === 110 && line.startsWith('new file mode ')) {             /* n */
        file.newMode = line.slice(14).trim();
        file.status = 'added';
        file.oldPath = null;
        continue;
      }
      if (c0 === 100 && line.startsWith('deleted file mode ')) {         /* d */
        file.oldMode = line.slice(18).trim();
        file.status = 'deleted';
        file.newPath = null;
        continue;
      }
      if (c0 === 114 && line.startsWith('rename from ')) {               /* r */
        file.renamedFrom = cleanPath(line.slice(12));
        file.status = 'renamed';
        continue;
      }
      if (c0 === 114 && line.startsWith('rename to ')) {
        file.renamedTo = cleanPath(line.slice(10));
        file.status = 'renamed';
        continue;
      }
      if (c0 === 99 && line.startsWith('copy from ')) {                  /* c */
        file.copiedFrom = cleanPath(line.slice(10));
        file.meta.push('copied');
        continue;
      }
      if (c0 === 99 && line.startsWith('copy to ')) {
        file.renamedTo = cleanPath(line.slice(8));
        continue;
      }
      if (c0 === 66 && line.startsWith('Binary files ')) {               /* B */
        file.binary = true;
        file.status = 'binary';
        continue;
      }
      if (c0 === 71 && line.startsWith('GIT binary patch')) {            /* G */
        file.binary = true;
        if (file.status !== 'added' && file.status !== 'deleted') file.status = 'binary';
        continue;
      }
      if (c0 === 105 && line.startsWith('index ')) {                     /* i */
        const sp = line.lastIndexOf(' ');
        if (sp > 6) {
          const mode = line.slice(sp + 1);
          if (/^\d{6}$/.test(mode) && !file.newMode) file.newMode = mode;
        }
        continue;
      }
      if (c0 === 100 && line.startsWith('diff --git ') === false &&
          line.startsWith('diff -')) continue;

      /* ── hunk ──────────────────────────────────────────────────────── */
      if (c0 === 64) {                                                   /* @ */
        const m = HUNK_RE.exec(line);
        if (!m) continue;

        if (!file) file = pushFile();

        const os = parseInt(m[1], 10);
        const oc = m[2] === undefined ? 1 : parseInt(m[2], 10);
        const ns = parseInt(m[3], 10);
        const nc = m[4] === undefined ? 1 : parseInt(m[4], 10);

        hunk = {
          oldStart: os,
          oldCount: oc,
          newStart: ns,
          newCount: nc,
          oldLeft: oc,
          newLeft: nc,
          section: m[5] || '',
          header: line.slice(0, line.length - (m[5] || '').length).trimEnd(),
          lines: [],
          rows: null
        };
        file.hunks.push(hunk);
        stats.hunks++;
        oldNo = oc === 0 && os === 0 ? 0 : os;
        newNo = nc === 0 && ns === 0 ? 0 : ns;
        continue;
      }

      /* Unknown preamble (commit message, email headers, …) — ignore. */
    }
    finishHunk();

    /* ── finalise ────────────────────────────────────────────────────── */

    const out = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (f.hunks.length === 0 && !f.binary && f.status === 'modified' &&
          !f.oldPath && !f.newPath) continue;

      if (f.oldPath === null && f.renamedFrom) f.oldPath = f.renamedFrom;
      if (f.newPath === null && f.renamedTo) f.newPath = f.renamedTo;

      if (!f.renamedFrom && f.oldPath && f.newPath && f.oldPath !== f.newPath &&
          f.status !== 'renamed') {
        /* `---`/`+++` disagree: that's a rename even without metadata */
        f.renamedFrom = f.oldPath;
        f.status = 'renamed';
      }

      if (f.status === 'added') f.oldPath = null;
      if (f.status === 'deleted') f.newPath = null;

      const path = f.newPath || f.oldPath || (f.renamedTo || f.renamedFrom) || 'diff';
      f.path = path;
      const slash = path.lastIndexOf('/');
      f.dir = slash === -1 ? '' : path.slice(0, slash + 1);
      f.base = slash === -1 ? path : path.slice(slash + 1);
      f.lang = PD.highlight.detect(path);

      if (f.status === 'added' && !f.newPath) f.newPath = path;
      if (f.status === 'deleted' && !f.oldPath) f.oldPath = path;

      f.displayFrom = f.status === 'renamed' ? (f.renamedFrom || f.oldPath) : null;
      f.displayTo = path;

      out.push(f);
    }

    /* Renumber ids after dropping empties */
    for (let i = 0; i < out.length; i++) out[i].id = i;

    if (out.length === 0) return null;

    stats.files = out.length;
    stats.ms = ((typeof performance !== 'undefined' ? performance : Date).now() - t0);

    return { files: out, stats: stats, text: text };
  }

  PD.parse = parse;
  PD.splitLines = splitLines;
})(window.PD = window.PD || {});
