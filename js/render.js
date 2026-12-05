/* ==========================================================================
   pasteadiff — turns the parsed model into virtual-scroll blocks and HTML.
   ========================================================================== */

(function (PD) {
  'use strict';

  const esc = PD.highlight.escapeHtml;

  const LINE_H = 20;
  const HUNK_H = 28;
  const FILE_H = 50;
  const BIN_H = 42;
  const META_H = 15;

  const SIGNS = { '+': '+', '-': '-', ' ': '' };

  /* ── pairing ───────────────────────────────────────────────────────────── */

  function pairRows(hunk) {
    if (hunk.rows) return hunk.rows;

    const rows = [];
    const ls = hunk.lines;
    let i = 0;

    while (i < ls.length) {
      if (ls[i].t === ' ') {
        rows.push({ l: ls[i], r: ls[i] });
        i++;
        continue;
      }

      const dels = [];
      const adds = [];
      while (i < ls.length && ls[i].t !== ' ') {
        if (ls[i].t === '-') dels.push(ls[i]);
        else adds.push(ls[i]);
        i++;
      }

      const n = Math.max(dels.length, adds.length);
      for (let k = 0; k < n; k++) {
        const l = dels[k] || null;
        const r = adds[k] || null;
        if (l && r) {
          l.pair = r;
          r.pair = l;
        }
        rows.push({ l: l, r: r });
      }
    }

    hunk.rows = rows;
    return rows;
  }

  /* Lazy word diff: only computed when a row actually becomes visible. */
  function ensurePair(a, b) {
    if (!a || !b || a._dr !== undefined) return;
    const d = PD.worddiff.pair(a.s, b.s);
    a._dr = d ? d[0] : null;
    b._dr = d ? d[1] : null;
  }

  function rangesFor(line) {
    if (!line || line._dr === undefined || !line._dr) return null;
    return line._dr;
  }

  /* ── metadata ──────────────────────────────────────────────────────────── */

  function metaParts(file) {
    const out = [];
    if (file.status === 'added') out.push({ text: 'new file' });
    else if (file.status === 'deleted') out.push({ text: 'deleted' });
    else if (file.status === 'renamed') out.push({ text: 'renamed' });
    else if (file.status === 'binary') out.push({ text: 'binary' });

    if (file.status === 'renamed' && file.similarity) {
      out.push({ text: file.similarity + '% similar' });
    }
    if (file.copiedFrom) out.push({ text: 'copied from ' + file.copiedFrom });
    if (file.oldMode && file.newMode && file.oldMode !== file.newMode) {
      out.push({ mode: 'mode ' + file.oldMode + ' → ' + file.newMode });
    } else if (file.newMode) {
      out.push({ mode: 'mode ' + file.newMode });
    }
    if (file.hunks.length > 1) out.push({ text: file.hunks.length + ' hunks' });
    if (file.meta.length) {
      for (let i = 0; i < file.meta.length; i++) out.push({ text: file.meta[i] });
    }
    return out;
  }

  function statusClass(file) {
    if (file.binary) return 'bin';
    if (file.status === 'added') return 'add';
    if (file.status === 'deleted') return 'del';
    if (file.status === 'renamed') return 'ren';
    return 'mod';
  }

  /* ── blocks ────────────────────────────────────────────────────────────── */

  function buildBlocks(state) {
    const blocks = [];

    for (let fi = 0; fi < state.files.length; fi++) {
      const file = state.files[fi];
      file._meta = metaParts(file);

      const header = { kind: 'file', file: file };
      file.firstBlock = blocks.length;
      blocks.push(header);

      if (file.collapsed) {
        file.lastBlock = blocks.length - 1;
        continue;
      }

      if (file.binary) {
        blocks.push({ kind: 'binary', file: file });
        file.lastBlock = blocks.length - 1;
        continue;
      }

      for (let hi = 0; hi < file.hunks.length; hi++) {
        const hunk = file.hunks[hi];
        const hideFmt = state.diffMode === 'syntax' && state.hideFormatting;
        const sx = hideFmt ? PD.structure.ensureHunk(hunk, file.lang) : null;
        const hiddenFmt = !!(sx && sx.formattingOnly);

        blocks.push({ kind: 'hunk', file: file, hunk: hunk, hiddenFmt: hiddenFmt });
        if (hiddenFmt) continue;

        const rows = pairRows(hunk);

        if (state.mode === 'split') {
          for (let r = 0; r < rows.length; r++) {
            blocks.push({
              kind: 'pair', file: file, hunk: hunk,
              left: rows[r].l, right: rows[r].r
            });
          }
        } else {
          const lines = hunk.lines;
          for (let li = 0; li < lines.length; li++) {
            blocks.push({ kind: 'line', file: file, hunk: hunk, line: lines[li] });
          }
        }
      }
      blocks.push({ kind: 'xbar', file: file });
      file.lastBlock = blocks.length - 1;
    }

    for (let i = 0; i < blocks.length; i++) blocks[i].i = i;
    return blocks;
  }

  /* ── estimates (for the scrollbar; real heights are measured) ──────────── */

  function visualLen(s) {
    let w = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c === 9) w += 4 - (w % 4);
      else if (c > 0x2e80) w += 2;
      else w++;
    }
    return w;
  }

  function wrappedLines(s, chars) {
    if (!chars || chars < 8) return 1;
    const len = visualLen(s);
    return len <= chars ? 1 : Math.ceil(len / chars);
  }

  function estimate(state, block) {
    switch (block.kind) {
      case 'file':
        return FILE_H + (block.file._meta && block.file._meta.length ? META_H : 0);
      case 'hunk':
        return HUNK_H;
      case 'binary':
        return BIN_H;
      case 'xbar':
        return 0;
      case 'line': {
        if (!state.wrap || !state.codeChars) return LINE_H;
        return wrappedLines(block.line.s, state.codeChars) * LINE_H;
      }
      case 'pair': {
        if (!state.codeCharsHalf) return LINE_H;
        const l = block.left ? wrappedLines(block.left.s, state.codeCharsHalf) : 1;
        const r = block.right ? wrappedLines(block.right.s, state.codeCharsHalf) : 1;
        return Math.max(l, r) * LINE_H;
      }
      default:
        return LINE_H;
    }
  }

  /* ── search overlays ───────────────────────────────────────────────────── */

  function hitsFor(state, block, side) {
    const hits = block.hits;
    let list = null;

    if (hits) {
      const src = side === 'r' ? hits.r : hits.l;
      if (src && src.length) {
        list = new Array(src.length);
        for (let i = 0; i < src.length; i++) {
          list[i] = { start: src[i][0], end: src[i][1], cls: 'hit' };
        }
      }
    }

    const active = state.activeMatch;
    if (active && active.bi === block.i && (active.side || 'l') === side) {
      if (!list) list = [];
      list.push({ start: active.start, end: active.end, cls: 'cur' });
    }
    return list;
  }

  function withIntraline(ranges, hits) {
    if (!ranges || !ranges.length) return hits;
    const out = hits ? hits.slice() : [];
    for (let i = 0; i < ranges.length; i++) {
      out.push({ start: ranges[i].start, end: ranges[i].end, cls: 'iw' });
    }
    return out;
  }

  /* ── renderers ─────────────────────────────────────────────────────────── */

  function renderFile(block) {
    const file = block.file;
    const cls = statusClass(file);
    const collapsed = !!file.collapsed;

    let path = '';
    if (file.status === 'renamed' && file.displayFrom &&
        file.displayFrom !== file.displayTo) {
      const from = file.displayFrom;
      const to = file.displayTo;
      const fs = from.lastIndexOf('/');
      const ts = to.lastIndexOf('/');
      const fromDir = fs === -1 ? '' : from.slice(0, fs + 1);
      const fromBase = fs === -1 ? from : from.slice(fs + 1);
      const toDir = ts === -1 ? '' : to.slice(0, ts + 1);
      const toBase = ts === -1 ? to : to.slice(ts + 1);

      if (fromDir === toDir) {
        path = '<span class="fdir">' + esc(toDir) + '</span>' +
               '<span class="fold">' + esc(fromBase) + '</span>' +
               '<span class="farrow">→</span>' +
               '<span class="fname">' + esc(toBase) + '</span>';
      } else {
        path = '<span class="fdir">' + esc(fromDir) + '</span>' +
               '<span class="fold">' + esc(fromBase) + '</span>' +
               '<span class="farrow">→</span>' +
               '<span class="fdir">' + esc(toDir) + '</span>' +
               '<span class="fname">' + esc(toBase) + '</span>';
      }
    } else {
      path = '<span class="fdir">' + esc(file.dir) + '</span>' +
             '<span class="fname">' + esc(file.base) + '</span>';
    }

    let meta = '';
    if (file._meta && file._meta.length) {
      const parts = [];
      for (let i = 0; i < file._meta.length; i++) {
        const p = file._meta[i];
        if (p.mode) {
          parts.push('<span class="chip">' + esc(p.mode) + '</span>');
        } else {
          parts.push('<span>' + esc(p.text) + '</span>');
        }
      }
      meta = '<div class="fmeta">' + parts.join('<span aria-hidden="true">·</span>') + '</div>';
    }

    const stats = file.binary
      ? ''
      : '<span class="fstats">' +
          (file.additions ? '<span class="a">+' + file.additions + '</span>' : '') +
          (file.deletions ? '<span class="d">−' + file.deletions + '</span>' : '') +
        '</span>';

    return '<div class="b-file ' + cls + (collapsed ? ' collapsed' : ' open') + '"' +
      ' data-i="' + block.i + '" data-file="' + file.id + '"' +
      ' role="button" tabindex="0" aria-expanded="' + (collapsed ? 'false' : 'true') + '">' +
      '<div class="fh-main">' +
        '<svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        '<span class="fs-dot ' + cls + '"></span>' +
        '<span class="fpath">' + path + '</span>' +
        stats +
      '</div>' +
      meta +
    '</div>';
  }

  function renderHunk(state, block) {
    const hunk = block.hunk;    const sx = state.diffMode === 'syntax'
      ? PD.structure.ensureHunk(hunk, block.file.lang)
      : null;

    const section = hunk.section
      ? '<span class="hunk-section">' + esc(hunk.section) + '</span>'
      : '';
    const hidden = !!block.hiddenFmt;
    const chip = sx && sx.formattingOnly
      ? '<button type="button" class="hunk-chip" title="' +
          (hidden
            ? 'Click to show all formatting-only hunks'
            : 'Click to hide all formatting-only hunks') +
          '">' + (hidden ? 'formatting only — hidden' : 'formatting only') + '</button>'
      : '';

    return '<div class="b-hunk' + (hidden ? ' fmt-hidden' : '') + '" data-i="' + block.i + '"' +
      ' data-file="' + block.file.id + '">' +
      '<span class="hunk-range">' + esc(hunk.header) + '</span>' + section + chip +
    '</div>';
  }

  function renderXbar(block) {
    const path = esc(block.file.path).replace(/"/g, '&quot;');
    return '<div class="file-xbar" data-file="' + block.file.id + '" data-path="' + path + '" hidden>' +
      '<div class="file-xthumb"></div>' +
    '</div>';
  }

  function renderBinary(block) {
    const file = block.file;
    return '<div class="b-binary" data-i="' + block.i + '" data-file="' + file.id + '">' +
      '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.8h5.2L13 5.6v8.6H4z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M9 2v4h4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>' +
      '<span>Binary file — contents not shown.</span>' +
      '<code>' + esc(file.path) + '</code>' +
    '</div>';
  }

  function noEol(line) {
    return line && line.noEol
      ? '<span class="noeol">no newline at end of file</span>'
      : '';
  }

  function renderLine(state, block) {
    const line = block.line;
    const file = block.file;
    const cls = line.t === '+' ? 'add' : line.t === '-' ? 'del' : 'ctx';

    let ranges = null;
    let fmt = false;

    if (state.diffMode === 'syntax') {
      const sx = PD.structure.ensureHunk(block.hunk, file.lang);
      if (sx && !sx.fallback) {
        if (line.t !== ' ') {
          ranges = line._sr || null;
          fmt = !!line._sfmt;
        }
      } else {
        if (line.t === '-' && line.pair) ensurePair(line, line.pair);
        else if (line.t === '+' && line.pair) ensurePair(line.pair, line);
        ranges = (line.t === '+' || line.t === '-') ? rangesFor(line) : null;
      }
    } else {
      if (line.t === '-' && line.pair) ensurePair(line, line.pair);
      else if (line.t === '+' && line.pair) ensurePair(line.pair, line);
      ranges = (line.t === '+' || line.t === '-') ? rangesFor(line) : null;
    }

    const hits = hitsFor(state, block, 'l');
    const code = PD.highlight.paint(line.s, file.lang, withIntraline(ranges, hits));

    return '<div class="b-line ' + cls + (fmt ? ' fmt' : '') + '" data-i="' + block.i + '"' +
      ' data-file="' + file.id + '">' +
      '<span class="ln old">' + (line.o || '') + '</span>' +
      '<span class="ln new">' + (line.n || '') + '</span>' +
      '<span class="sg">' + SIGNS[line.t] + '</span>' +
      '<span class="cd">' + code + noEol(line) + '</span>' +
    '</div>';
  }

  function half(file, line, side, state, block, sx) {
    if (!line) {
      return '<div class="half filler ' + (side === 'r' ? 'right' : '') + '">' +
        '<span class="ln"></span><span class="sg"></span><span class="cd"></span>' +
      '</div>';
    }

    const cls = line.t === '+' ? 'add' : line.t === '-' ? 'del' : 'ctx';
    let ranges = null;
    let fmt = false;

    if (sx) {
      if (line.t !== ' ') {
        ranges = line._sr || null;
        fmt = !!line._sfmt;
      }
    } else {
      ranges = (line.t === '+' || line.t === '-') ? rangesFor(line) : null;
    }

    const hits = hitsFor(state, block, side);
    const code = PD.highlight.paint(line.s, file.lang, withIntraline(ranges, hits));

    return '<div class="half ' + cls + (side === 'r' ? ' right' : '') + (fmt ? ' fmt' : '') + '">' +
      '<span class="ln">' + ((side === 'r' ? line.n : line.o) || '') + '</span>' +
      '<span class="sg">' + SIGNS[line.t] + '</span>' +
      '<span class="cd">' + code + noEol(line) + '</span>' +
    '</div>';
  }

  function renderPair(state, block) {
    const file = block.file;
    const l = block.left;
    const r = block.right;

    const sx = state.diffMode === 'syntax'
      ? PD.structure.ensureHunk(block.hunk, file.lang)
      : null;
    const structural = sx && !sx.fallback ? sx : null;

    if (!structural && l && r && l.t === '-' && r.t === '+') ensurePair(l, r);

    const same = l && r && l === r;
    return '<div class="b-pair' + (same ? ' ctx' : '') + '" data-i="' + block.i + '"' +
      ' data-file="' + file.id + '">' +
      half(file, l, 'l', state, block, structural) +
      half(file, r, 'r', state, block, structural) +
    '</div>';
  }

  function render(state, block) {
    switch (block.kind) {
      case 'file': return renderFile(block);
      case 'hunk': return renderHunk(state, block);
      case 'binary': return renderBinary(block);
      case 'xbar': return renderXbar(block);
      case 'line': return renderLine(state, block);
      case 'pair': return renderPair(state, block);
      default: return '';
    }
  }

  PD.view = {
    buildBlocks: buildBlocks,
    estimate: estimate,
    render: render,
    pairRows: pairRows,
    metaParts: metaParts,
    statusClass: statusClass,
    visualLen: visualLen
  };
})(window.PD = window.PD || {});
