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
    btnExpandAll: $('btn-expand-all'),
    btnCollapseAll: $('btn-collapse-all'),
    btnPrevChange: $('btn-prev-change'),
    btnNextChange: $('btn-next-change'),
    btnFmt: $('btn-fmt'),
    btnAllFiles: $('btn-all-files'),
    crumb: $('crumb'),
    crumbStat: $('crumb-stat'),
    crumbPath: $('crumb-path'),
    search: $('search'),
    finder: $('finder'),
    finderCount: $('finder-count'),
    findCase: $('find-case'),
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
    hideFormatting: false,
    fmtHiddenCount: 0,
    caseSensitive: false,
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
    changes: [],
    changeCursor: -1,
    navScrolling: 0,
    fileScrollX: Object.create(null),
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

  function fileMaxChars(file) {
    if (file._maxChars !== undefined) return file._maxChars;
    let max = 0;
    for (let hi = 0; hi < file.hunks.length; hi++) {
      const lines = file.hunks[hi].lines;
      for (let li = 0; li < lines.length; li++) {
        const w = PD.view.visualLen(lines[li].s || '');
        if (w > max) max = w;
      }
    }
    file._maxChars = max;
    return max;
  }

  function codeAreaWidth() {
    const vw = els.scroller.clientWidth || window.innerWidth;
    return Math.max(40, vw - state.lnW * 2 - 16);
  }

  function fileCodeWidth(file) {
    const available = codeAreaWidth();
    const text = fileMaxChars(file) * state.ch + 30;
    return Math.max(available, Math.ceil(text) + 2);
  }

  function fileOverflow(file) {
    return Math.max(0, fileCodeWidth(file) - codeAreaWidth());
  }

  function applyFileOffsets(fileId) {
    if (state.mode !== 'unified' || state.wrap) return;
    const file = state.files[fileId];
    if (!file) return;
    const width = fileCodeWidth(file);
    const offset = state.fileScrollX[fileId] || 0;
    const rows = els.content.querySelectorAll('[data-file="' + fileId + '"]');
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row.querySelector('.cd')) continue;
      row.style.setProperty('--cw', width + 'px');
      row.style.setProperty('--fx', (-offset) + 'px');
    }
    updateFileScrollbar(fileId);
  }

  function applyAllFileOffsets() {
    const rows = els.content.querySelectorAll('[data-file]');
    const seen = Object.create(null);
    for (let i = 0; i < rows.length; i++) {
      const id = rows[i].dataset.file;
      if (id === undefined || seen[id]) continue;
      seen[id] = true;
      applyFileOffsets(Number(id));
    }
  }

  function setFileOffset(fileId, value) {
    const file = state.files[fileId];
    if (!file) return;
    const max = fileOverflow(file);
    const offset = Math.max(0, Math.min(max, value));
    state.fileScrollX[fileId] = offset;
    applyFileOffsets(fileId);
  }

  function fileBarGeometry(file, bar) {
    const overflow = fileOverflow(file);
    const track = bar.clientWidth;
    const view = codeAreaWidth();
    const thumbW = Math.max(20, Math.round(track * view / (view + overflow)));
    return {
      overflow: overflow,
      track: track,
      thumbW: thumbW,
      maxLeft: Math.max(0, track - thumbW)
    };
  }

  function updateFileScrollbar(fileId) {
    const bar = els.content.querySelector('.file-xbar[data-file="' + fileId + '"]');
    if (!bar) return;
    if (state.mode !== 'unified' || state.wrap) {
      bar.hidden = true;
      return;
    }
    const file = state.files[fileId];
    if (!file || fileOverflow(file) <= 0) {
      bar.hidden = true;
      return;
    }

    bar.hidden = false;
    const geom = fileBarGeometry(file, bar);
    let offset = state.fileScrollX[fileId] || 0;
    if (offset > geom.overflow) offset = geom.overflow;
    const left = geom.overflow > 0
      ? Math.round(offset / geom.overflow * geom.maxLeft)
      : 0;
    const thumb = bar.firstElementChild;
    thumb.style.width = geom.thumbW + 'px';
    thumb.style.transform = 'translateX(' + left + 'px)';
  }

  function onHorizontalWheel(e) {
    if (state.mode !== 'unified' || state.wrap) return;
    let dx = e.deltaX;
    if (!dx && e.shiftKey) dx = e.deltaY;
    if (!dx) return;
    const row = e.target && e.target.closest ? e.target.closest('[data-file]') : null;
    if (!row) return;
    const id = Number(row.dataset.file);
    const file = state.files[id];
    if (!file || fileOverflow(file) <= 0) return;

    e.preventDefault();
    setFileOffset(id, (state.fileScrollX[id] || 0) + dx);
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

    applyAllFileOffsets();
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

      state.files = orderFiles(parsed.files);
      state.stats = parsed.stats;
      state.raw = text;
      state.query = '';
      state.matches = [];
      state.matchIndex = -1;
      state.activeMatch = null;
      state.activeFile = -1;
      state.collapsedFolders = Object.create(null);
      state.fileScrollX = Object.create(null);

      els.search.value = '';
      els.finder.classList.remove('has-query');
      els.finderCount.textContent = '';
      els.filefilter.value = '';
      updateFinderCount();

      showWorkspace();
      measureChars();
      updateMetrics();
      updateHeaderStats();
      updateFmtButton();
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
    state.changes = [];
    state.changeCursor = -1;
    state.fmtHiddenCount = 0;
    state.fileScrollX = Object.create(null);
    state.collapsedFolders = Object.create(null);

    els.search.value = '';
    els.filefilter.value = '';
    els.finderCount.textContent = '';
    els.finder.classList.remove('has-query');
    els.filelist.textContent = '';
    if (state.list) state.list.setItems([]);
    updateFmtButton();
    updateAllFilesButton();
    updateChangeButtons();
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
    state.changes = [];
    state.fmtHiddenCount = 0;
    for (let i = 0; i < state.blocks.length; i++) {
      const b = state.blocks[i];
      if (b.kind !== 'hunk') continue;
      if (b.hiddenFmt) state.fmtHiddenCount++;
      else state.changes.push(i);
    }
    state.list.setItems(state.blocks);
    state.activeFile = -1;
    syncCurrentFile(true);
    state.changeCursor = changeIndexAtTop();
    updateChangeButtons();
    updateFmtButton();
    updateAllFilesButton();
  }

  function changeIndexAtTop() {
    if (!state.changes.length || !state.list) return -1;
    const top = state.list.topIndex();
    for (let i = 0; i < state.changes.length; i++) {
      if (state.changes[i] >= top) return i;
    }
    return state.changes.length - 1;
  }

  function updateChangeButtons() {
    if (!els.btnPrevChange || !els.btnNextChange) return;
    const has = !!state.stats && state.changes.length > 0;
    const cursor = state.changeCursor;
    els.btnPrevChange.disabled = !has || cursor <= 0;
    els.btnNextChange.disabled = !has || cursor >= state.changes.length - 1;
  }

  function goChange(dir) {
    if (!state.changes.length || !state.list) return;
    let cursor = state.changeCursor;
    if (cursor < 0 && dir < 0) return;
    const target = cursor + dir;
    if (target < 0 || target >= state.changes.length) return;

    state.changeCursor = target;
    state.navScrolling = Date.now();
    const blockIndex = state.changes[target];
    state.list.scrollToIndex(blockIndex, 'start');
    const block = state.blocks[blockIndex];
    if (block && block.file) setActiveFile(block.file.id);
    flashBlock(blockIndex);
    updateChangeButtons();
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

  function orderedChildren(node) {
    const entries = [];
    node.folders.forEach(function (folder) {
      entries.push({ folder: folder, sort: folder.name });
    });
    for (let i = 0; i < node.files.length; i++) {
      entries.push({ file: node.files[i], sort: node.files[i].base });
    }
    entries.sort(function (a, b) {
      const by = byName(a.sort, b.sort);
      if (by) return by;
      if (a.folder && !b.folder) return -1;
      if (!a.folder && b.folder) return 1;
      return 0;
    });
    return entries;
  }

  /* Files in the exact order the sidebar shows them, so the diff body and
     change navigation follow the same order as the tree. */
  function flattenTree(node, out) {
    const entries = orderedChildren(node);
    for (let i = 0; i < entries.length; i++) {
      if (entries[i].folder) flattenTree(entries[i].folder, out);
      else out.push(entries[i].file);
    }
  }

  function orderFiles(files) {
    const out = [];
    flattenTree(buildTree(files), out);
    for (let i = 0; i < out.length; i++) out[i].id = i;
    return out;
  }

  function renderFolder(folder, depth, frag) {
    /* Collapse single-child folders into one row (src/components/ui). */
    let target = folder;
    let label = folder.name;
    while (target.files.length === 0 && target.folders.size === 1) {
      target = target.folders.values().next().value;
      label += '/' + target.name;
    }

    const collapsed = !!state.collapsedFolders[target.path];

    const wrap = document.createElement('div');
    wrap.className = 'folder' + (collapsed ? ' collapsed' : '');
    wrap.dataset.path = target.path;
    wrap.setAttribute('role', 'none');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'folderitem';
    btn.dataset.folder = target.path;
    btn.style.setProperty('--depth', Math.min(depth, 8));
    btn.title = target.path;
    btn.setAttribute('role', 'treeitem');
    btn.setAttribute('aria-level', String(depth + 1));
    btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    btn.setAttribute('aria-label', target.path + ' folder');
    btn.innerHTML =
      '<span class="fo-chev">' + CHEVRON_ICON + '</span>' +
      '<span class="fo-ic">' + FOLDER_ICON + '</span>' +
      '<span class="fo-name">' + esc(label) + '</span>' +
      '<span class="fi-stat">' + statHtml(target.additions, target.deletions) + '</span>';

    const children = document.createElement('div');
    children.className = 'folder-children';
    children.setAttribute('role', 'group');
    renderTree(target, depth + 1, children);

    wrap.appendChild(btn);
    wrap.appendChild(children);
    frag.appendChild(wrap);
  }

  function renderFile(f, depth, frag) {
    const cls = PD.view.statusClass(f);
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'fileitem';
    item.dataset.file = String(f.id);
    item.dataset.path = f.path.toLowerCase();
    item.style.setProperty('--depth', Math.min(depth, 8));
    item.title = f.path;
    item.setAttribute('role', 'treeitem');
    item.setAttribute('aria-level', String(depth + 1));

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

  function renderTree(node, depth, frag) {
    const entries = orderedChildren(node);
    for (let i = 0; i < entries.length; i++) {
      if (entries[i].folder) renderFolder(entries[i].folder, depth, frag);
      else renderFile(entries[i].file, depth, frag);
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

  function visibleSidebarRows() {
    const all = els.filelist.querySelectorAll('.folderitem, .fileitem');
    const out = [];
    for (let i = 0; i < all.length; i++) {
      if (all[i].getClientRects().length) out.push(all[i]);
    }
    return out;
  }

  function setAllFolders(collapsed) {
    const folders = els.filelist.querySelectorAll('.folder');
    for (let i = 0; i < folders.length; i++) {
      const wrap = folders[i];
      if (!wrap.querySelector('.folderitem')) continue;
      setFolderCollapsed(wrap, collapsed);
    }
  }

  function focusSidebarRow(row) {
    if (!row) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
  }

  function sidebarKeydown(e) {
    const rows = visibleSidebarRows();
    if (!rows.length) return;
    const active = document.activeElement;
    const idx = rows.indexOf(active);
    const current = idx >= 0 ? rows[idx] : null;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusSidebarRow(idx < 0 ? rows[0] : rows[Math.min(rows.length - 1, idx + 1)]);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusSidebarRow(idx < 0 ? rows[rows.length - 1] : rows[Math.max(0, idx - 1)]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusSidebarRow(rows[0]);
    } else if (e.key === 'End') {
      e.preventDefault();
      focusSidebarRow(rows[rows.length - 1]);
    } else if (e.key === 'ArrowRight' && current && current.classList.contains('folderitem')) {
      e.preventDefault();
      const wrap = current.parentElement;
      if (wrap.classList.contains('collapsed')) {
        setFolderCollapsed(wrap, false);
      } else {
        const nextRow = rows[idx + 1];
        if (nextRow && Number(nextRow.getAttribute('aria-level')) > Number(current.getAttribute('aria-level'))) {
          focusSidebarRow(nextRow);
        }
      }
    } else if (e.key === 'ArrowLeft' && current) {
      e.preventDefault();
      const level = Number(current.getAttribute('aria-level'));
      const parentWrap = current.parentElement;
      if (current.classList.contains('folderitem') && !parentWrap.classList.contains('collapsed')) {
        setFolderCollapsed(parentWrap, true);
      } else {
        for (let i = idx - 1; i >= 0; i--) {
          if (Number(rows[i].getAttribute('aria-level')) < level) {
            focusSidebarRow(rows[i]);
            break;
          }
        }
      }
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
    state.navScrolling = Date.now();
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
    if (prev) {
      prev.classList.remove('active');
      prev.removeAttribute('aria-current');
    }
    const next = els.filelist.querySelector('.fileitem[data-file="' + id + '"]');
    if (next) {
      next.classList.add('active');
      next.setAttribute('aria-current', 'true');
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
    const navigating = !force && state.navScrolling &&
      Date.now() - state.navScrolling <= 200;
    if (!navigating) {
      if (force || id !== state.activeFile) setActiveFile(id);
      state.changeCursor = changeIndexAtTop();
    }
    updateChangeButtons();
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

  function collapsibleFiles() {
    const out = [];
    for (let i = 0; i < state.files.length; i++) {
      const f = state.files[i];
      if (f.hunks.length || f.binary) out.push(f);
    }
    return out;
  }

  function allFilesCollapsed() {
    const files = collapsibleFiles();
    if (!files.length) return false;
    for (let i = 0; i < files.length; i++) {
      if (!files[i].collapsed) return false;
    }
    return true;
  }

  function updateAllFilesButton() {
    if (!els.btnAllFiles) return;
    const total = collapsibleFiles().length;
    const all = allFilesCollapsed();
    els.btnAllFiles.disabled = !state.stats || total === 0;
    els.btnAllFiles.textContent = all ? 'Expand files' : 'Collapse files';
    els.btnAllFiles.title = all
      ? 'Expand all file sections (Shift+E)'
      : 'Collapse all file sections (Shift+C)';
  }

  function setAllFiles(collapsed) {
    if (!state.stats) return;
    let anchorId = state.activeFile;
    if (anchorId < 0 && state.list) {
      const top = state.blocks[state.list.topIndex()];
      anchorId = top && top.file ? top.file.id : -1;
    }
    const files = collapsibleFiles();
    for (let i = 0; i < files.length; i++) files[i].collapsed = !!collapsed;
    rebuild();
    if (anchorId >= 0 && state.files[anchorId]) {
      state.list.scrollToIndex(state.files[anchorId].firstBlock, 'start');
    }
  }

  function toggleCollapse(id) {
    const f = state.files[id];
    if (!f) return;
    f.collapsed = !f.collapsed;
    rebuild();
  }

  /* ── search ────────────────────────────────────────────────────────────── */

  const MAX_MATCHES = 4000;

  function findRanges(text, needle) {
    if (!text) return null;
    const hay = state.caseSensitive ? text : text.toLowerCase();
    const find = state.caseSensitive ? needle : needle.toLowerCase();
    if (hay.indexOf(find) === -1) return null;
    const out = [];
    let at = 0;
    while (out.length < 200) {
      at = hay.indexOf(find, at);
      if (at === -1) break;
      out.push([at, at + find.length]);
      at += find.length;
    }
    return out.length ? out : null;
  }

  function buildHits() {
    for (let i = 0; i < state.blocks.length; i++) {
      const b = state.blocks[i];
      if (b.hits) delete b.hits;
    }

    state.matches = [];
    const needle = state.query.trim();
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

  function updateCaseButton() {
    if (!els.findCase) return;
    els.findCase.setAttribute('aria-pressed', state.caseSensitive ? 'true' : 'false');
    els.findCase.title = state.caseSensitive ? 'Match case: on' : 'Match case: off';
  }

  function setCaseSensitive(on) {
    state.caseSensitive = !!on;
    LS.set('pd-case', on ? '1' : '0');
    updateCaseButton();
    if (!state.query) return;
    state.matchIndex = -1;
    state.activeMatch = null;
    buildHits();
    updateFinderCount();
    if (state.list) state.list.update();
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

  function updateFmtButton() {
    if (!els.btnFmt) return;
    const available = !!state.stats;
    els.btnFmt.disabled = !available;
    els.btnFmt.setAttribute('aria-pressed', state.hideFormatting ? 'true' : 'false');

    if (!available) {
      els.btnFmt.textContent = 'Hide formatting';
      els.btnFmt.title = 'Hide formatting-only hunks (h)';
    } else if (state.hideFormatting) {
      els.btnFmt.textContent = 'Formatting hidden' +
        (state.fmtHiddenCount ? ' (' + state.fmtHiddenCount + ')' : '');
      els.btnFmt.title = state.fmtHiddenCount
        ? 'Hiding ' + state.fmtHiddenCount + ' formatting-only ' +
          (state.fmtHiddenCount === 1 ? 'hunk' : 'hunks') + ' — click to show them'
        : 'No formatting-only hunks are hidden — click to show';
    } else {
      els.btnFmt.textContent = 'Hide formatting';
      els.btnFmt.title = state.diffMode === 'syntax'
        ? 'Hide formatting-only hunks (h)'
        : 'Hide formatting-only hunks — switches to Syntax mode (h)';
    }
  }

  function setHideFormatting(on) {
    on = !!on;
    if (on && state.diffMode !== 'syntax') {
      state.diffMode = 'syntax';
      LS.set('pd-diff', 'syntax');
      updateDiffButtons();
    }
    state.hideFormatting = on;
    LS.set('pd-hide-fmt', on ? '1' : '0');
    if (!state.stats) {
      updateFmtButton();
      return;
    }
    const cur = state.activeFile;
    rebuild();
    if (cur >= 0 && state.files[cur]) {
      state.list.scrollToIndex(state.files[cur].firstBlock, 'start');
    }
    if (on) {
      toast(state.fmtHiddenCount
        ? 'Hid ' + state.fmtHiddenCount + ' formatting-only ' +
          (state.fmtHiddenCount === 1 ? 'hunk' : 'hunks')
        : 'No formatting-only hunks in this diff', 'info');
    }
  }

  function setDiffMode(mode) {
    if (mode !== 'syntax') mode = 'text';
    if (mode === state.diffMode) return;
    const cur = state.activeFile;
    state.diffMode = mode;
    LS.set('pd-diff', mode);
    if (mode === 'text' && state.hideFormatting) {
      state.hideFormatting = false;
      LS.set('pd-hide-fmt', '0');
    }
    updateDiffButtons();
    updateFmtButton();
    if (state.stats && state.list) {
      rebuild();
      if (cur >= 0 && state.files[cur]) {
        state.list.scrollToIndex(state.files[cur].firstBlock, 'start');
      }
    }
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
      render: function (block) { return PD.view.render(state, block); },
      onRender: applyAllFileOffsets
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

    els.btnFmt.addEventListener('click', function () {
      setHideFormatting(!state.hideFormatting);
    });

    els.btnAllFiles.addEventListener('click', function () {
      setAllFiles(!allFilesCollapsed());
    });

    els.btnPrevChange.addEventListener('click', function () { goChange(-1); });
    els.btnNextChange.addEventListener('click', function () { goChange(1); });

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
    els.filelist.addEventListener('keydown', sidebarKeydown);
    els.btnExpandAll.addEventListener('click', function () { setAllFolders(false); });
    els.btnCollapseAll.addEventListener('click', function () { setAllFolders(true); });

    els.filefilter.addEventListener('input', filterFiles);
    els.filefilter.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        const rows = visibleSidebarRows();
        for (let i = 0; i < rows.length; i++) {
          if (rows[i].classList.contains('fileitem')) {
            scrollToFile(Number(rows[i].dataset.file));
            closeNav();
            break;
          }
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        els.filefilter.value = '';
        filterFiles();
        els.filefilter.blur();
      }
    });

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

    /* per-file horizontal scrolling */
    els.scroller.addEventListener('wheel', onHorizontalWheel, { passive: false });

    let barDrag = null;
    els.content.addEventListener('pointerdown', function (e) {
      const bar = e.target.closest && e.target.closest('.file-xbar');
      if (!bar) return;
      if (state.mode !== 'unified' || state.wrap) return;
      const id = Number(bar.dataset.file);
      const file = state.files[id];
      if (!file) return;

      const rect = bar.getBoundingClientRect();
      const geom = fileBarGeometry(file, bar);
      if (e.target !== bar.firstElementChild) {
        const frac = (e.clientX - rect.left - geom.thumbW / 2) / Math.max(1, geom.maxLeft);
        setFileOffset(id, frac * geom.overflow);
      }
      barDrag = {
        id: id,
        startX: e.clientX,
        startOffset: state.fileScrollX[id] || 0,
        geom: geom
      };
      if (bar.setPointerCapture) bar.setPointerCapture(e.pointerId);
      e.preventDefault();
      e.stopPropagation();
    });

    window.addEventListener('pointermove', function (e) {
      if (!barDrag) return;
      const geom = barDrag.geom;
      const dx = e.clientX - barDrag.startX;
      setFileOffset(barDrag.id, barDrag.startOffset + (dx / Math.max(1, geom.maxLeft)) * geom.overflow);
    });

    window.addEventListener('pointerup', function () { barDrag = null; });
    window.addEventListener('pointercancel', function () { barDrag = null; });

    /* file header collapse + formatting-only chip */
    els.content.addEventListener('click', function (e) {
      const chip = e.target.closest('.hunk-chip');
      if (chip) {
        e.preventDefault();
        setHideFormatting(!state.hideFormatting);
        return;
      }
      if (e.target.closest('.file-xbar')) return;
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
    els.findCase.addEventListener('click', function () { setCaseSensitive(!state.caseSensitive); });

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
        case 'h': if (state.stats) { e.preventDefault(); setHideFormatting(!state.hideFormatting); } break;
        case 'E': if (state.stats) { e.preventDefault(); setAllFiles(false); } break;
        case 'C': if (state.stats) { e.preventDefault(); setAllFiles(true); } break;
        case 'j': if (state.stats) { e.preventDefault(); goChange(1); } break;
        case 'k': if (state.stats) { e.preventDefault(); goChange(-1); } break;
        case 'f': if (state.stats) { e.preventDefault(); els.filefilter.focus(); els.filefilter.select(); } break;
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
    state.hideFormatting = state.diffMode === 'syntax' && LS.get('pd-hide-fmt') === '1';
    state.caseSensitive = LS.get('pd-case') === '1';

    /* platform-specific modifier hints */
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    if (!isMac) {
      const mods = document.querySelectorAll('.kbd-mod');
      for (let i = 0; i < mods.length; i++) mods[i].textContent = 'Ctrl';
    }

    bind();
    updateModeButtons();
    updateDiffButtons();
    updateFmtButton();
    updateAllFilesButton();
    updateCaseButton();
    updateWrapButton();

    state.list.setItems([]);

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }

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
