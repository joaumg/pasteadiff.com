/* ==========================================================================
   pasteadiff — application shell.
   ========================================================================== */

(function (PD) {
  'use strict';

  const $ = function (id) { return document.getElementById(id); };

  const els = {
    app: document.querySelector('.app'),
    empty: $('empty'),
    workspace: $('workspace'),
    headstats: $('headstats'),
    statFiles: $('stat-files'),
    statAdd: $('stat-add'),
    statDel: $('stat-del'),
    dropcard: $('dropcard'),
    btnPaste: $('btn-paste'),
    btnFile: $('btn-file'),
    btnSample: $('btn-sample'),
    btnNew: $('btn-new'),
    btnWrap: $('btn-wrap'),
    btnTheme: $('btn-theme'),
    btnShare: $('btn-share'),
    btnFiles: $('btn-files'),
    btnHelp: $('btn-help'),
    seg: document.querySelector('.seg'),
    diffseg: $('diffseg'),
    sidebar: $('sidebar'),
    scrim: $('scrim'),
    filelist: $('filelist'),
    sbCount: $('sb-count'),
    filefilter: $('filefilter'),
    crumb: $('crumb'),
    crumbStat: $('crumb-stat'),
    crumbPath: $('crumb-path'),
    search: $('search'),
    finder: $('finder'),
    finderCount: $('finder-count'),
    findPrev: $('find-prev'),
    findNext: $('find-next'),
    scroller: $('scroller'),
    spacer: $('spacer'),
    content: $('content'),
    sbFiles: $('sb-files'),
    sbLines: $('sb-lines'),
    sbChanged: $('sb-changed'),
    sbTime: $('sb-time'),
    dropoverlay: $('dropoverlay'),
    toasts: $('toasts'),
    fileinput: $('fileinput'),
    help: $('help'),
    metaTheme: $('meta-theme')
  };

  const state = {
    files: [],
    blocks: [],
    stats: null,
    raw: '',
    mode: 'split',
    wrap: false,
    diffMode: 'text',
    query: '',
    matches: [],
    matchIndex: -1,
    activeMatch: null,
    hits: null,
    ch: 7.8,
    lnW: 52,
    codeChars: 100,
    codeCharsHalf: 50,
    activeFile: -1,
    list: null,
    collapsedFolders: Object.create(null),
    theme: 'dark'
  };

  const LS = {
    get: function (k) {
      try { return localStorage.getItem(k); } catch (e) { return null; }
    },
    set: function (k, v) {
      try { localStorage.setItem(k, v); } catch (e) {}
    }
  };

  /* ── theme ─────────────────────────────────────────────────────────────── */

  function setTheme(theme, persist) {
    state.theme = theme;
    document.documentElement.dataset.theme = theme;
    if (els.metaTheme) {
      els.metaTheme.setAttribute('content', theme === 'light' ? '#ffffff' : '#0b0d10');
    }
    if (persist) LS.set('pd-theme', theme);
  }

  function toggleTheme() {
    setTheme(state.theme === 'dark' ? 'light' : 'dark', true);
  }

  /* ── toasts ────────────────────────────────────────────────────────────── */

  const ICONS = {
    ok: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.2 12 13 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    err: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    info: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 7.2v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="4.9" r=".9" fill="currentColor"/></svg>'
  };

  function toast(message, kind) {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || 'info');
    el.innerHTML = (ICONS[kind] || ICONS.info) + '<span></span>';
    el.lastChild.textContent = message;
    els.toasts.appendChild(el);
    while (els.toasts.children.length > 3) els.toasts.removeChild(els.toasts.firstChild);
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { el.remove(); }, 220);
    }, 3200);
  }

  /* ── measurement ───────────────────────────────────────────────────────── */

  let probe = null;

  function measureChars() {
    if (!probe) {
      probe = document.createElement('span');
      probe.className = 'measure';
      probe.textContent = '00000000000000000000000000000000000000000000000000';
      document.body.appendChild(probe);
    }
    const w = probe.getBoundingClientRect().width / 50;
    if (w > 1) state.ch = w;
  }

  function updateMetrics() {
    const digits = Math.max(3, String(Math.max(state.stats ? state.stats.maxLine : 0, 1)).length);
    state.lnW = Math.round(digits * state.ch + 12);
    document.documentElement.style.setProperty('--ln-w', state.lnW + 'px');

    const vw = els.scroller.clientWidth || window.innerWidth;
    const gutter = state.lnW * 2 + 16 + 6;
    state.codeChars = Math.max(8, Math.floor((vw - gutter - 28) / state.ch));
    const halfGutter = state.lnW + 16 + 6 + 14;
    state.codeCharsHalf = Math.max(8, Math.floor((vw / 2 - halfGutter) / state.ch));

    const maxChars = Math.max(20, Math.min(state.stats ? state.stats.maxChars : 80, 20000));

    if (state.mode === 'unified' && !state.wrap) {
      const width = Math.max(vw, gutter + maxChars * state.ch + 28);
      els.content.style.width = Math.ceil(width) + 'px';
    } else {
      els.content.style.width = '';
    }
  }

  function onResize() {
    if (!state.stats) return;
    measureChars();
    updateMetrics();
    if (state.list) state.list.refresh();
  }

  /* ── format helpers ────────────────────────────────────────────────────── */

  function plural(n, one, many) {
    return n + ' ' + (n === 1 ? one : (many || one + 's'));
  }

  function parseTime(ms) {
    if (ms < 1) return '<1 ms';
    if (ms < 10) return (Math.round(ms * 10) / 10) + ' ms';
    return Math.round(ms) + ' ms';
  }

  /* ── load / reset ──────────────────────────────────────────────────────── */

  function looksLikeDiff(text) {
    if (typeof text !== 'string') return false;
    if (/^diff --git /m.test(text) || /^diff --cc /m.test(text) || /^Index: /m.test(text)) return true;
    if (/^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/m.test(text)) return true;
    if (/^--- .+\n\+\+\+ /m.test(text)) return true;
    return false;
  }

  function load(text) {
    if (typeof text !== 'string') return;
    text = text.replace(/^\uFEFF/, '');

    if (!text.trim()) {
      toast('Paste a git diff to get started', 'info');
      return;
    }

    const huge = text.length > 2000000;

    const run = function () {
      let parsed = null;
      try {
        parsed = PD.parse(text);
      } catch (err) {
        console.error(err);
      }

      if (!parsed || !parsed.files.length) {
        toast("That doesn't look like a git diff", 'err');
        return;
      }

      state.files = parsed.files;
      state.stats = parsed.stats;
      state.raw = text;
      state.query = '';
      state.matches = [];
      state.matchIndex = -1;
      state.activeMatch = null;
      state.activeFile = -1;
      state.collapsedFolders = Object.create(null);

      els.search.value = '';
      els.finder.classList.remove('has-query');
      els.finderCount.textContent = '';
      els.filefilter.value = '';
      updateFinderCount();

      showWorkspace();
      measureChars();
      updateMetrics();
      updateHeaderStats();
      buildSidebar();
      els.scroller.scrollTop = 0;
      els.scroller.scrollLeft = 0;
      rebuild();
      updateStatus();

      document.title = plural(parsed.files.length, 'file') + ' · pasteadiff';
      els.scroller.focus({ preventScroll: true });
    };

    if (huge) {
      toast('Large diff — parsing…', 'info');
      requestAnimationFrame(function () { setTimeout(run, 0); });
    } else {
      run();
    }
  }

  function showWorkspace() {
    els.empty.hidden = true;
    els.workspace.hidden = false;
    els.app.classList.add('has-diff');
    els.headstats.hidden = false;
    closeNav();
    requestAnimationFrame(function () {
      if (state.list) state.list.update();
    });
  }

  function showEmpty() {
    closeNav();
    if (els.help.open) els.help.close();

    state.files = [];
    state.blocks = [];
    state.stats = null;
    state.raw = '';
    state.query = '';
    state.matches = [];
    state.matchIndex = -1;
    state.activeMatch = null;
    state.activeFile = -1;
    state.collapsedFolders = Object.create(null);

    els.search.value = '';
    els.filefilter.value = '';
    els.finderCount.textContent = '';
    els.finder.classList.remove('has-query');
    els.filelist.textContent = '';
    if (state.list) state.list.setItems([]);
    els.workspace.hidden = true;
    els.empty.hidden = false;
    els.app.classList.remove('has-diff');
    els.headstats.hidden = true;
    els.content.style.width = '';
    document.title = 'pasteadiff — a fast, private diff viewer';

    if (location.hash) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  /* ── rebuilding the view ───────────────────────────────────────────────── */

  function rebuild() {
    state.blocks = PD.view.buildBlocks(state);
    if (state.query) {
      state.activeMatch = null;
      state.matchIndex = -1;
      buildHits();
      updateFinderCount();
    }
    state.list.setItems(state.blocks);
    state.activeFile = -1;
    syncCurrentFile(true);
  }

  function updateHeaderStats() {
    const s = state.stats;
    els.statFiles.textContent = plural(s.files, 'file');
    els.statAdd.textContent = '+' + s.additions;
    els.statDel.textContent = '−' + s.deletions;
    els.sbCount.textContent = s.files;
  }

  function updateStatus() {
    const s = state.stats;
    if (!s) return;
    els.sbFiles.textContent = plural(s.files, 'file');
    els.sbLines.textContent = s.totalLines.toLocaleString() + ' diff lines';
    els.sbChanged.innerHTML =
      '<span class="sb-add">+' + s.additions + '</span> ' +
      '<span class="sb-del">−' + s.deletions + '</span>';
    els.sbTime.textContent = 'parsed in ' + parseTime(s.ms);
  }

  /* ── sidebar ───────────────────────────────────────────────────────────── */

  const FOLDER_ICON =
    '<svg viewBox="0 0 16 16" aria-hidden="true">' +
      '<path d="M1.75 4.4A1.4 1.4 0 0 1 3.15 3h2.9L7.4 4.5h5.45a1.4 1.4 0 0 1 1.4 1.4v5.7a1.4 1.4 0 0 1-1.4 1.4H3.15a1.4 1.4 0 0 1-1.4-1.4Z" ' +
        'fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/>' +
    '</svg>';

  const CHEVRON_ICON =
    '<svg viewBox="0 0 16 16" aria-hidden="true">' +
      '<path d="m6 4 4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.7" ' +
        'stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';

  function byName(a, b) {
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  }

  /* Build a directory tree from the changed files and total the line changes
     of every descendant file into each folder. */
  function buildTree(files) {
    const root = { name: '', path: '', folders: new Map(), files: [], additions: 0, deletions: 0 };

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const parts = f.path.split('/');
      parts.pop();

      let node = root;
      let path = '';
      for (let j = 0; j < parts.length; j++) {
        const name = parts[j];
        path = path ? path + '/' + name : name;
        let child = node.folders.get(name);
        if (!child) {
          child = { name: name, path: path, folders: new Map(), files: [], additions: 0, deletions: 0 };
          node.folders.set(name, child);
        }
        node = child;
      }
      node.files.push(f);
    }

    aggregateTree(root);
    return root;
  }

  function aggregateTree(node) {
    for (let i = 0; i < node.files.length; i++) {
      node.additions += node.files[i].additions;
      node.deletions += node.files[i].deletions;
    }
    node.folders.forEach(function (child) {
      aggregateTree(child);
      node.additions += child.additions;
      node.deletions += child.deletions;
    });
  }

  function statHtml(additions, deletions) {
    return (additions ? '<i class="a">+' + additions + '</i>' : '') +
           (deletions ? '<i class="d">−' + deletions + '</i>' : '');
  }

  function renderTree(node, depth, frag) {
    const folders = Array.from(node.folders.values()).sort(function (a, b) {
      return byName(a.name, b.name);
    });
    const files = node.files.slice().sort(function (a, b) {
      return byName(a.base, b.base);
    });

    for (let i = 0; i < folders.length; i++) {
      const folder = folders[i];
      const collapsed = !!state.collapsedFolders[folder.path];

      const wrap = document.createElement('div');
      wrap.className = 'folder' + (collapsed ? ' collapsed' : '');
      wrap.dataset.path = folder.path;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'folderitem';
      btn.dataset.folder = folder.path;
      btn.style.setProperty('--depth', depth);
      btn.title = folder.path;
      btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      btn.setAttribute('aria-label', folder.path + ' folder');
      btn.innerHTML =
        '<span class="fo-chev">' + CHEVRON_ICON + '</span>' +
        '<span class="fo-ic">' + FOLDER_ICON + '</span>' +
        '<span class="fo-name">' + esc(folder.name) + '</span>' +
        '<span class="fi-stat">' + statHtml(folder.additions, folder.deletions) + '</span>';

      const children = document.createElement('div');
      children.className = 'folder-children';
      renderTree(folder, depth + 1, children);

      wrap.appendChild(btn);
      wrap.appendChild(children);
      frag.appendChild(wrap);
    }

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const cls = PD.view.statusClass(f);
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'fileitem';
      item.dataset.file = String(f.id);
      item.dataset.path = f.path.toLowerCase();
      item.style.setProperty('--depth', depth);
      item.title = f.path;

      const glyph = cls === 'add' ? '+' : cls === 'del' ? '−' : cls === 'ren' ? '→' : cls === 'bin' ? '∅' : '•';
      const stat = f.binary ? '<i class="n">bin</i>' : statHtml(f.additions, f.deletions);

      item.innerHTML =
        '<span class="fi-ic ' + cls + '">' + glyph + '</span>' +
        '<span class="fi-main">' +
          '<span class="fi-name">' + esc(f.base) + '</span>' +
        '</span>' +
        '<span class="fi-stat">' + stat + '</span>';

      frag.appendChild(item);
    }
  }

  function buildSidebar() {
    const frag = document.createDocumentFragment();
    renderTree(buildTree(state.files), 0, frag);
    els.filelist.classList.remove('filtering');
    els.filelist.textContent = '';
    els.filelist.appendChild(frag);
  }

  function esc(s) {
    return PD.highlight.escapeHtml(s == null ? '' : String(s));
  }

  function setFolderCollapsed(wrap, collapsed) {
    wrap.classList.toggle('collapsed', collapsed);
    state.collapsedFolders[wrap.dataset.path] = collapsed;
    const btn = wrap.firstElementChild;
    if (btn) btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  }

  /* Make sure every ancestor folder of a file is open (e.g. when the active
     file changes while scrolling). */
  function revealFile(item) {
    let node = item.parentElement;
    while (node && node !== els.filelist) {
      if (node.classList.contains('folder')) setFolderCollapsed(node, false);
      node = node.parentElement;
    }
  }

  function filterFiles() {
    const q = els.filefilter.value.trim().toLowerCase();
    els.filelist.classList.toggle('filtering', !!q);

    const files = els.filelist.querySelectorAll('.fileitem');
    for (let i = 0; i < files.length; i++) {
      const it = files[i];
      it.classList.toggle('filtered', !!q && it.dataset.path.indexOf(q) === -1);
    }

    const folders = els.filelist.querySelectorAll('.folder');
    for (let i = folders.length - 1; i >= 0; i--) {
      const folder = folders[i];
      folder.classList.toggle('filtered',
        !!q && !folder.querySelector('.fileitem:not(.filtered)'));
    }
  }

  function scrollToFile(id) {
    const f = state.files[id];
    if (!f || !state.list) return;
    state.list.scrollToIndex(f.firstBlock, 'start');
    flashBlock(f.firstBlock);
    setActiveFile(f.id);
  }

  function setActiveFile(id) {
    state.activeFile = id;
    const f = state.files[id];
    if (!f) return;

    els.crumbPath.textContent = f.displayTo;
    els.crumbStat.className = 'cr-stat ' + PD.view.statusClass(f);
    els.crumb.title = f.path;

    const prev = els.filelist.querySelector('.fileitem.active');
    if (prev) prev.classList.remove('active');
    const next = els.filelist.querySelector('.fileitem[data-file="' + id + '"]');
    if (next) {
      next.classList.add('active');
      revealFile(next);
      next.scrollIntoView({ block: 'nearest' });
    }
  }

  function syncCurrentFile(force) {
    if (!state.files.length) return;
    const i = state.list ? state.list.topIndex() : 0;
    const block = state.blocks[i];
    if (!block) return;
    const id = block.file ? block.file.id : -1;
    if (id === -1) return;
    if (force || id !== state.activeFile) setActiveFile(id);
  }

  function flashBlock(index) {
    requestAnimationFrame(function () {
      const node = state.list.rowNode(index);
      if (!node) return;
      node.classList.add('flash');
      setTimeout(function () { node.classList.remove('flash'); }, 1100);
    });
  }

  /* ── collapse ──────────────────────────────────────────────────────────── */

  function toggleCollapse(id) {
    const f = state.files[id];
    if (!f) return;
    f.collapsed = !f.collapsed;
    rebuild();
    state.list.scrollToIndex(f.firstBlock, 'start');
  }

  /* ── search ────────────────────────────────────────────────────────────── */

  const MAX_MATCHES = 4000;

  function findRanges(text, needle) {
    if (!text) return null;
    const lower = text.toLowerCase();
    if (lower.indexOf(needle) === -1) return null;
    const out = [];
    let at = 0;
    while (out.length < 30) {
      at = lower.indexOf(needle, at);
      if (at === -1) break;
      out.push([at, at + needle.length]);
      at += needle.length;
    }
    return out.length ? out : null;
  }

  function buildHits() {
    for (let i = 0; i < state.blocks.length; i++) {
      const b = state.blocks[i];
      if (b.hits) delete b.hits;
    }

    state.matches = [];
    const needle = state.query.trim().toLowerCase();
    if (!needle) return;

    for (let bi = 0; bi < state.blocks.length; bi++) {
      const b = state.blocks[bi];
      if (b.kind === 'line') {
        const r = findRanges(b.line.s, needle);
        if (r) {
          b.hits = { l: r };
          for (let k = 0; k < r.length; k++) {
            state.matches.push({ bi: bi, side: 'l', start: r[k][0], end: r[k][1] });
            if (state.matches.length >= MAX_MATCHES) break;
          }
        }
      } else if (b.kind === 'pair') {
        let l = null;
        let r = null;
        if (b.left && b.right && b.left === b.right) {
          l = findRanges(b.left.s, needle);
          r = l;
        } else {
          if (b.left) l = findRanges(b.left.s, needle);
          if (b.right) r = findRanges(b.right.s, needle);
        }
        if (l || r) {
          b.hits = { l: l || [], r: r || [] };
          if (l) {
            for (let k = 0; k < l.length; k++) {
              state.matches.push({ bi: bi, side: 'l', start: l[k][0], end: l[k][1] });
              if (state.matches.length >= MAX_MATCHES) break;
            }
          }
          if (r && r !== l) {
            for (let k = 0; k < r.length; k++) {
              state.matches.push({ bi: bi, side: 'r', start: r[k][0], end: r[k][1] });
              if (state.matches.length >= MAX_MATCHES) break;
            }
          }
        }
      }
      if (state.matches.length >= MAX_MATCHES) break;
    }
  }

  function updateFinderCount() {
    const total = state.matches.length;
    if (els.findNext) {
      els.findNext.disabled = total === 0;
      els.findPrev.disabled = total === 0;
    }
    if (!state.query) {
      els.finderCount.textContent = '';
      els.finder.classList.remove('has-query');
      return;
    }
    els.finder.classList.add('has-query');
    if (!total) {
      els.finderCount.textContent = '0';
      return;
    }
    els.finderCount.textContent = state.matchIndex >= 0
      ? (state.matchIndex + 1) + '/' + total
      : String(total);
  }

  function setQuery(q, jump) {
    state.query = q;
    state.matchIndex = -1;
    state.activeMatch = null;
    buildHits();
    updateFinderCount();
    if (state.list) state.list.update();
    if (jump && state.matches.length) nextMatch(1);
  }

  function nextMatch(dir) {
    if (!state.matches.length) return;
    const total = state.matches.length;
    let idx;
    if (state.matchIndex < 0) idx = dir > 0 ? 0 : total - 1;
    else idx = (state.matchIndex + dir + total) % total;

    state.matchIndex = idx;
    state.activeMatch = state.matches[idx];
    updateFinderCount();
    state.list.scrollToIndex(state.activeMatch.bi, 'center');
    flashBlock(state.activeMatch.bi);
  }

  /* ── mode / wrap ───────────────────────────────────────────────────────── */

  function updateModeButtons() {
    document.documentElement.dataset.mode = state.mode;
    const buttons = els.seg.querySelectorAll('button');
    for (let i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-pressed',
        buttons[i].dataset.mode === state.mode ? 'true' : 'false');
    }
  }

  function updateDiffButtons() {
    document.documentElement.dataset.diff = state.diffMode;
    if (!els.diffseg) return;
    const buttons = els.diffseg.querySelectorAll('button');
    for (let i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-pressed',
        buttons[i].dataset.diff === state.diffMode ? 'true' : 'false');
    }
  }

  function setDiffMode(mode) {
    if (mode !== 'syntax') mode = 'text';
    if (mode === state.diffMode) return;
    state.diffMode = mode;
    LS.set('pd-diff', mode);
    updateDiffButtons();
    if (state.stats && state.list) state.list.update();
  }

  function updateWrapButton() {
    const split = state.mode === 'split';
    els.btnWrap.setAttribute('aria-pressed', split || state.wrap ? 'true' : 'false');
    els.btnWrap.disabled = split;
    els.btnWrap.title = split
      ? 'Split view always wraps long lines'
      : 'Wrap long lines (w)';
    document.documentElement.dataset.wrap = (split || state.wrap) ? '1' : '0';
  }

  function setMode(mode) {
    if (mode === state.mode) return;
    const cur = state.activeFile;
    state.mode = mode;
    LS.set('pd-mode', mode);
    updateModeButtons();
    updateWrapButton();
    updateMetrics();

    if (state.stats) {
      els.scroller.scrollLeft = 0;
      rebuild();
      if (cur >= 0 && state.files[cur]) {
        state.list.scrollToIndex(state.files[cur].firstBlock, 'start');
      }
    }
  }

  function setWrap(on) {
    if (state.mode === 'split') {
      toast('Split view always wraps long lines', 'info');
      return;
    }
    state.wrap = on;
    LS.set('pd-wrap', on ? '1' : '0');
    updateWrapButton();
    updateMetrics();
    if (state.stats) {
      state.list.refresh();
    }
  }

  /* ── share links ───────────────────────────────────────────────────────── */

  function b64url(bytes) {
    let s = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function unb64url(str) {
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
    const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes;
  }

  async function gzip(text) {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }

  async function gunzip(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).text();
  }

  async function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }

  async function share() {
    if (!state.raw) return;
    let encoded;

    try {
      if (typeof CompressionStream === 'function') {
        const bytes = await gzip(state.raw);
        if (bytes.length > 140000) {
          toast('This diff is too large to fit in a link', 'err');
          return;
        }
        encoded = 'gz.' + b64url(bytes);
      } else {
        const bytes = new TextEncoder().encode(state.raw);
        if (bytes.length > 60000) {
          toast('This diff is too large to fit in a link', 'err');
          return;
        }
        encoded = 'txt.' + b64url(bytes);
      }
    } catch (e) {
      toast('Could not build a share link', 'err');
      return;
    }

    const base = location.href.split('#')[0];
    const url = base + '#d=' + encoded;
    history.replaceState(null, '', '#d=' + encoded);
    try {
      await copyText(url);
      toast('Link copied — the diff stays in the URL, never on a server', 'ok');
    } catch (e) {
      toast('Link is in the address bar', 'info');
    }
  }

  async function loadHash() {
    const m = /^#d=(gz|txt)\.([A-Za-z0-9_-]+)$/.exec(location.hash);
    if (!m) return false;

    try {
      const bytes = unb64url(m[2]);
      let text;
      if (m[1] === 'gz') {
        if (typeof DecompressionStream !== 'function') throw new Error('no gunzip');
        text = await gunzip(bytes);
      } else {
        text = new TextDecoder().decode(bytes);
      }
      load(text);
      return true;
    } catch (e) {
      toast('That share link could not be decoded', 'err');
      return false;
    }
  }

  /* ── file input / drop / paste ─────────────────────────────────────────── */

  function readFiles(fileList) {
    const files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    Promise.all(files.map(function (f) {
      return f.text().then(function (t) { return t; }).catch(function () { return ''; });
    })).then(function (texts) {
      const joined = texts.filter(Boolean).join('\n');
      if (!joined.trim()) {
        toast('Those files are empty', 'err');
        return;
      }
      load(joined);
    });
  }

  function pasteFromClipboard() {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      toast('Clipboard access is not available — use ⌘V', 'err');
      return;
    }
    navigator.clipboard.readText().then(function (text) {
      if (!text || !text.trim()) {
        toast('Your clipboard is empty', 'info');
        return;
      }
      if (!looksLikeDiff(text)) {
        toast("Clipboard doesn't look like a git diff", 'err');
        return;
      }
      load(text);
    }).catch(function () {
      toast('Could not read the clipboard — use ⌘V instead', 'err');
    });
  }

  /* ── mobile nav ────────────────────────────────────────────────────────── */

  function openNav() {
    els.workspace.classList.add('nav-open');
    els.scrim.hidden = false;
    els.btnFiles.setAttribute('aria-expanded', 'true');
  }

  function closeNav() {
    els.workspace.classList.remove('nav-open');
    els.scrim.hidden = true;
    if (els.btnFiles) els.btnFiles.setAttribute('aria-expanded', 'false');
  }

  function toggleNav() {
    if (els.workspace.classList.contains('nav-open')) closeNav();
    else openNav();
  }

  /* ── wiring ────────────────────────────────────────────────────────────── */

  function bind() {
    state.list = PD.VirtualList({
      scroller: els.scroller,
      content: els.content,
      spacer: els.spacer,
      estimate: function (block) { return PD.view.estimate(state, block); },
      render: function (block) { return PD.view.render(state, block); }
    });

    /* theme */
    els.btnTheme.addEventListener('click', toggleTheme);

    /* mode */
    els.seg.addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-mode]');
      if (btn) setMode(btn.dataset.mode);
    });

    els.diffseg.addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-diff]');
      if (btn) setDiffMode(btn.dataset.diff);
    });

    els.btnWrap.addEventListener('click', function () { setWrap(!state.wrap); });
    els.btnShare.addEventListener('click', share);
    els.btnNew.addEventListener('click', showEmpty);
    els.btnHelp.addEventListener('click', function () {
      if (!els.help.open) els.help.showModal();
    });

    const brand = $('brand');
    brand.addEventListener('click', function (e) {
      if (state.raw) { e.preventDefault(); showEmpty(); }
    });

    /* empty state */
    els.dropcard.addEventListener('click', function () { els.fileinput.click(); });
    els.dropcard.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); els.fileinput.click(); }
    });
    els.btnPaste.addEventListener('click', function (e) {
      e.stopPropagation();
      pasteFromClipboard();
    });
    els.btnFile.addEventListener('click', function (e) {
      e.stopPropagation();
      els.fileinput.click();
    });
    els.btnSample.addEventListener('click', function () { load(PD.SAMPLE); });

    els.fileinput.addEventListener('change', function () {
      readFiles(els.fileinput.files);
      els.fileinput.value = '';
    });

    /* sidebar */
    els.filelist.addEventListener('click', function (e) {
      const folderBtn = e.target.closest('.folderitem');
      if (folderBtn) {
        const wrap = folderBtn.parentElement;
        if (wrap && wrap.classList.contains('folder')) {
          setFolderCollapsed(wrap, !wrap.classList.contains('collapsed'));
        }
        return;
      }
      const item = e.target.closest('.fileitem');
      if (!item) return;
      scrollToFile(Number(item.dataset.file));
      closeNav();
    });

    els.filefilter.addEventListener('input', filterFiles);

    els.crumb.addEventListener('click', function () {
      if (state.activeFile >= 0) scrollToFile(state.activeFile);
    });

    /* current file tracking */
    let syncPending = false;
    els.scroller.addEventListener('scroll', function () {
      if (syncPending) return;
      syncPending = true;
      requestAnimationFrame(function () {
        syncPending = false;
        syncCurrentFile(false);
      });
    }, { passive: true });

    /* file header collapse */
    els.content.addEventListener('click', function (e) {
      const header = e.target.closest('.b-file');
      if (header) toggleCollapse(Number(header.dataset.file));
    });
    els.content.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('b-file')) {
        e.preventDefault();
        toggleCollapse(Number(e.target.dataset.file));
      }
    });

    /* search */
    let searchTimer = 0;
    els.search.addEventListener('input', function () {
      const q = els.search.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { setQuery(q, false); }, 90);
    });

    els.search.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        clearTimeout(searchTimer);
        if (state.query !== els.search.value) setQuery(els.search.value, false);
        nextMatch(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        els.search.value = '';
        setQuery('', false);
        els.search.blur();
      }
    });

    els.findNext.addEventListener('click', function () { nextMatch(1); els.search.focus(); });
    els.findPrev.addEventListener('click', function () { nextMatch(-1); els.search.focus(); });

    /* mobile nav */
    els.btnFiles.addEventListener('click', toggleNav);
    els.scrim.addEventListener('click', closeNav);

    /* drop */
    let dragDepth = 0;
    window.addEventListener('dragenter', function (e) {
      if (!e.dataTransfer) return;
      if (!Array.prototype.some.call(e.dataTransfer.types || [], function (t) {
        return t === 'Files' || t === 'text/plain';
      })) return;
      e.preventDefault();
      dragDepth++;
      els.dropoverlay.hidden = false;
      els.dropcard.classList.add('dragging');
    });

    window.addEventListener('dragover', function (e) {
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      e.preventDefault();
    });

    window.addEventListener('dragleave', function (e) {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) {
        els.dropoverlay.hidden = true;
        els.dropcard.classList.remove('dragging');
      }
    });

    window.addEventListener('drop', function (e) {
      e.preventDefault();
      dragDepth = 0;
      els.dropoverlay.hidden = true;
      els.dropcard.classList.remove('dragging');

      const dt = e.dataTransfer;
      if (!dt) return;
      if (dt.files && dt.files.length) {
        readFiles(dt.files);
        return;
      }
      const text = dt.getData('text/plain');
      if (text && text.trim()) {
        if (!looksLikeDiff(text)) {
          toast("That doesn't look like a git diff", 'err');
          return;
        }
        load(text);
      }
    });

    /* paste */
    document.addEventListener('paste', function (e) {
      const t = e.target;
      if (t && t.closest && t.closest('input, textarea, [contenteditable="true"]')) return;
      const dt = e.clipboardData;
      if (!dt) return;
      const text = dt.getData('text/plain');
      if (!text || !text.trim()) return;
      if (!looksLikeDiff(text)) {
        toast("Clipboard doesn't look like a git diff", 'err');
        return;
      }
      e.preventDefault();
      load(text);
    });

    /* keyboard */
    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'f' || e.key === 'F') && state.stats) {
        e.preventDefault();
        els.search.focus();
        els.search.select();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return;

      switch (e.key) {
        case 's': if (state.stats) { e.preventDefault(); setMode('split'); } break;
        case 'u': if (state.stats) { e.preventDefault(); setMode('unified'); } break;
        case 'd': if (state.stats) { e.preventDefault(); setDiffMode(state.diffMode === 'syntax' ? 'text' : 'syntax'); } break;
        case 'w': if (state.stats) { e.preventDefault(); setWrap(!state.wrap); } break;
        case 't': e.preventDefault(); toggleTheme(); break;
        case '/': if (state.stats) { e.preventDefault(); els.search.focus(); els.search.select(); } break;
        case 'n': if (state.query) { e.preventDefault(); nextMatch(1); } break;
        case 'p': if (state.query) { e.preventDefault(); nextMatch(-1); } break;
        case ']': if (state.files.length) { e.preventDefault(); navFile(1); } break;
        case '[': if (state.files.length) { e.preventDefault(); navFile(-1); } break;
        case '?': e.preventDefault(); if (!els.help.open) els.help.showModal(); break;
        case 'Escape':
          if (els.help.open) els.help.close();
          else if (els.workspace.classList.contains('nav-open')) closeNav();
          break;
        default: break;
      }
    });

    window.addEventListener('resize', debounce(onResize, 120));

    window.addEventListener('hashchange', function () {
      if (/^#d=/.test(location.hash)) loadHash();
    });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { onResize(); });
    }
  }

  function navFile(dir) {
    let id = state.activeFile;
    if (id < 0) id = 0;
    else id = Math.max(0, Math.min(state.files.length - 1, id + dir));
    scrollToFile(id);
  }

  function debounce(fn, ms) {
    let timer = 0;
    return function () {
      clearTimeout(timer);
      timer = setTimeout(fn, ms);
    };
  }

  /* ── boot ──────────────────────────────────────────────────────────────── */

  function boot() {
    setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', false);

    const storedMode = LS.get('pd-mode');
    if (storedMode === 'unified' || storedMode === 'split') {
      state.mode = storedMode;
    } else {
      state.mode = window.matchMedia && matchMedia('(max-width: 760px)').matches
        ? 'unified' : 'split';
    }
    const storedWrap = LS.get('pd-wrap');
    if (storedWrap === '0' || storedWrap === '1') {
      state.wrap = storedWrap === '1';
    } else {
      state.wrap = !!(window.matchMedia && matchMedia('(max-width: 760px)').matches);
    }
    state.diffMode = LS.get('pd-diff') === 'syntax' ? 'syntax' : 'text';

    /* platform-specific modifier hints */
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    if (!isMac) {
      const mods = document.querySelectorAll('.kbd-mod');
      for (let i = 0; i < mods.length; i++) mods[i].textContent = 'Ctrl';
    }

    bind();
    updateModeButtons();
    updateDiffButtons();
    updateWrapButton();

    state.list.setItems([]);

    if (location.hash === '#sample') {
      load(PD.SAMPLE);
    } else if (/^#d=/.test(location.hash)) {
      loadHash();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window.PD = window.PD || {});
