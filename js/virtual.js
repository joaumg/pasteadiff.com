/* ==========================================================================
   pasteadiff — variable-height virtual scroller.
   Only the rows near the viewport exist in the DOM; heights are measured once
   and cached in a Fenwick tree so wrapped lines stay perfectly aligned.
   ========================================================================== */

(function (PD) {
  'use strict';

  function Fenwick(n) {
    this.n = n;
    this.t = new Float64Array(n + 1);
  }

  Fenwick.prototype.add = function (i, v) {
    const n = this.n;
    for (let k = i + 1; k <= n; k += k & -k) this.t[k] += v;
  };

  /* sum of heights [0, i) */
  Fenwick.prototype.sum = function (i) {
    let s = 0;
    for (let k = i; k > 0; k -= k & -k) s += this.t[k];
    return s;
  };

  Fenwick.prototype.total = function () {
    return this.sum(this.n);
  };

  /* index of the item that contains y (i.e. count of items before y) */
  Fenwick.prototype.find = function (y) {
    let pos = 0;
    let rem = y;
    let pw = 1;
    while (pw * 2 <= this.n) pw *= 2;
    for (; pw > 0; pw >>= 1) {
      if (pos + pw <= this.n && this.t[pos + pw] <= rem) {
        pos += pw;
        rem -= this.t[pos];
      }
    }
    return pos;
  };

  function VirtualList(opts) {
    const scroller = opts.scroller;
    const content = opts.content;
    const spacer = opts.spacer;
    const renderItem = opts.render;
    const onRender = typeof opts.onRender === 'function' ? opts.onRender : null;
    const estimate = opts.estimate;
    const overscan = opts.overscan == null ? 5 : opts.overscan;
    const bottomPad = opts.bottomPad == null ? 12 : opts.bottomPad;

    let items = [];
    let heights = [];
    let tree = null;
    let start = -1;
    let end = -1;
    let raf = 0;
    let pending = false;
    let destroyed = false;

    function setItems(next) {
      items = next || [];
      heights = new Array(items.length);
      tree = new Fenwick(items.length);
      for (let i = 0; i < items.length; i++) {
        const h = Math.max(1, estimate(items[i], i));
        heights[i] = h;
        tree.add(i, h);
      }
      spacer.style.height = (tree.total() + bottomPad) + 'px';
      start = end = -1;
      update(true);
    }

    function update(force) {
      if (destroyed) return;
      if (!tree || !items.length) {
        content.textContent = '';
        spacer.style.height = '0px';
        return;
      }

      const vh = scroller.clientHeight;
      if (!vh) return;

      const st = scroller.scrollTop;
      let s = tree.find(st);
      if (s >= items.length) s = items.length - 1;
      s = Math.max(0, s - overscan);

      let e = tree.find(st + vh);
      if (e < s) e = s;
      e = Math.min(items.length - 1, e + overscan);

      if (!force && s === start && e === end) return;

      start = s;
      end = e;

      const top = tree.sum(s);
      content.style.transform = 'translateY(' + top + 'px)';

      let html = '';
      for (let i = s; i <= e; i++) html += renderItem(items[i], i);
      content.innerHTML = html;

      measure(s, top);
      if (onRender) onRender();
    }

    function measure(from, oldTop) {
      const rows = content.children;
      if (!rows.length) return;

      let changed = false;

      for (let k = 0; k < rows.length; k++) {
        const i = from + k;
        if (i >= heights.length) break;
        const h = rows[k].getBoundingClientRect().height;
        if (h > 0 && Math.abs(h - heights[i]) > 0.2) {
          tree.add(i, h - heights[i]);
          heights[i] = h;
          changed = true;
        }
      }

      if (!changed) return;

      spacer.style.height = (tree.total() + bottomPad) + 'px';

      const newTop = tree.sum(from);
      if (Math.abs(newTop - oldTop) > 0.2) {
        content.style.transform = 'translateY(' + newTop + 'px)';
        scroller.scrollTop += newTop - oldTop;
      }
    }

    function onScroll() {
      if (pending) return;
      pending = true;
      raf = requestAnimationFrame(function () {
        pending = false;
        update(false);
      });
    }

    function scrollToIndex(index, align) {
      if (!items.length) return 0;
      const i = Math.max(0, Math.min(items.length - 1, index));
      let y = tree.sum(i);
      const vh = scroller.clientHeight;
      const h = heights[i] || 20;
      if (align === 'center') y -= Math.max(0, (vh - h) / 2);
      else if (align === 'end') y -= Math.max(0, vh - h);
      scroller.scrollTop = Math.max(0, y);
      start = end = -1;
      update(true);
      return i;
    }

    function topIndex() {
      if (!tree || !items.length) return 0;
      return Math.max(0, Math.min(items.length - 1, tree.find(scroller.scrollTop)));
    }

    function refresh() {
      if (!items.length) return;
      const anchor = topIndex();
      tree = new Fenwick(items.length);
      for (let i = 0; i < items.length; i++) {
        const h = Math.max(1, estimate(items[i], i));
        heights[i] = h;
        tree.add(i, h);
      }
      spacer.style.height = (tree.total() + bottomPad) + 'px';
      start = end = -1;
      scroller.scrollTop = tree.sum(anchor);
      update(true);
    }

    function rowNode(index) {
      return content.querySelector('[data-i="' + index + '"]');
    }

    scroller.addEventListener('scroll', onScroll, { passive: true });

    const api = {
      setItems: setItems,
      update: function () { start = end = -1; update(true); },
      refresh: refresh,
      scrollToIndex: scrollToIndex,
      topIndex: topIndex,
      rowNode: rowNode,
      get count() { return items.length; },
      get scroller() { return scroller; },
      destroy: function () {
        destroyed = true;
        scroller.removeEventListener('scroll', onScroll);
        if (raf) cancelAnimationFrame(raf);
        content.textContent = '';
        spacer.style.height = '0px';
      }
    };

    return api;
  }

  PD.VirtualList = VirtualList;
})(window.PD = window.PD || {});
