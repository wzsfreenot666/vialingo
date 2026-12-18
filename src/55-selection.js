/* ============================================================================
   * 55 - 划词监听：选区变化 → 通知 UI 显示“译”气泡
   * ========================================================================== */

  const SelectionWatcher = (function () {
    let timer = null;

    function schedule(ms) {
      clearTimeout(timer);
      timer = setTimeout(evaluate, ms === undefined ? 160 : ms);
    }

    function hide() {
      if (window.VL_UI && window.VL_UI.hideSelectionBubble) window.VL_UI.hideSelectionBubble();
    }

    function evaluate() {
      const cfg = APP_CONFIG;
      if (!cfg || !cfg.selectionEnabled) { hide(); return; }
      let sel;
      try { sel = window.getSelection ? window.getSelection() : null; } catch (e) { sel = null; }
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) { hide(); return; }
      const text = String(sel.toString() || '').trim();
      if (!text || text.length > 8000) { hide(); return; }

      const anchor = sel.anchorNode;
      const anchorEl = anchor && (anchor.nodeType === 1 ? anchor : anchor.parentElement);
      if (anchorEl) {
        // 选区在 Shadow DOM（脚本自己的面板）里 → 不弹气泡
        try { if (anchorEl.getRootNode && anchorEl.getRootNode() !== document) { hide(); return; } } catch (e) {}
        try {
          if (anchorEl.closest && anchorEl.closest('#vialingo-root')) { hide(); return; }
        } catch (e) {}
      }

      let rect = null;
      try {
        const range = sel.getRangeAt(0);
        rect = range.getBoundingClientRect();
        if ((!rect || (rect.width === 0 && rect.height === 0))) {
          const rects = range.getClientRects();
          if (rects && rects.length) rect = rects[rects.length - 1];
        }
      } catch (e) { rect = null; }
      if (!rect || (rect.width === 0 && rect.height === 0)) { hide(); return; }

      if (window.VL_UI && window.VL_UI.showSelectionBubble) {
        window.VL_UI.showSelectionBubble({
          text: text,
          rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height }
        });
      }
    }

    function init() {
      document.addEventListener('selectionchange', function () { schedule(180); });
      document.addEventListener('mouseup', function () { schedule(60); }, true);
      document.addEventListener('touchend', function () { schedule(80); }, { capture: true, passive: true });
      window.addEventListener('scroll', function () { schedule(120); }, true);
      window.addEventListener('resize', function () { schedule(120); });
    }

    return { init: init, evaluateNow: evaluate, schedule: schedule, hide: hide };
  })();