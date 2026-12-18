/* ============================================================================
   * 50 - 网页翻译（全文 / 双语对照）
   *   收集文本节点 → 去重 → 分批发给当前引擎 → 替换原文或插入译文
   * ========================================================================== */

  function makeCancelToken() {
    const listeners = [];
    return {
      _aborted: false,
      get aborted() { return this._aborted; },
      abort: function () {
        if (this._aborted) return;
        this._aborted = true;
        listeners.slice().forEach(function (fn) { try { fn(); } catch (e) {} });
      },
      addEventListener: function (type, fn) { if (type === 'abort') listeners.push(fn); },
      removeEventListener: function (type, fn) { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }
    };
  }

  const PageTranslator = (function () {
    const SKIP_TAGS = {};
    ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'OPTGROUP',
      'CODE', 'PRE', 'KBD', 'SAMP', 'VAR', 'SVG', 'CANVAS', 'IFRAME', 'OBJECT', 'EMBED', 'AUDIO', 'VIDEO',
      'MAP', 'AREA', 'MATH', 'HEAD', 'META', 'LINK', 'TITLE', 'RT', 'RP', 'BUTTON'
    ].forEach(function (t) { SKIP_TAGS[t] = true; });

    const state = {
      status: 'idle', // idle | translating | done
      phase: 'idle', // idle | requesting | applying | error
      total: 0,
      done: 0,
      percent: 0,
      cancelled: false,
      lastError: '',
      mode: 'bilingual',
      items: [],
      inserted: [],
      token: null,
      batchIndex: 0,
      batchCount: 0,
      requestStartedAt: 0,
      activeSeconds: 0,
      providerName: ''
    };
    const listeners = new Set();

    function emit() {
      const snap = getState();
      listeners.forEach(function (cb) { try { cb(snap); } catch (e) {} });
    }
    function getState() {
      return {
        status: state.status, phase: state.phase, total: state.total, done: state.done, percent: state.percent,
        cancelled: state.cancelled, lastError: state.lastError, mode: state.mode,
        batchIndex: state.batchIndex, batchCount: state.batchCount,
        activeSeconds: state.activeSeconds, providerName: state.providerName
      };
    }
    function subscribe(cb) { listeners.add(cb); return function () { listeners.delete(cb); }; }

    function ensurePageStyle() {
      if (document.getElementById('vialingo-page-style')) return;
      const style = document.createElement('style');
      style.id = 'vialingo-page-style';
      style.textContent = [
        '.vl-bi { color: #2563eb; background: rgba(79, 127, 255, 0.08); border-bottom: 1px dashed rgba(79, 127, 255, 0.45); border-radius: 2px; font-style: normal; text-decoration: none; }',
        '.vl-bi.vl-bi-block { display: block; margin: 4px 0 0; padding: 2px 0 2px 8px; border-left: 3px solid #4f7fff; border-bottom: 0; border-radius: 0 4px 4px 0; color: inherit; opacity: .86; background: rgba(79, 127, 255, 0.07); }',
        '@media (prefers-color-scheme: dark) { .vl-bi { color: #93b4ff; } .vl-bi.vl-bi-block { color: inherit; } }'
      ].join('\n');
      (document.head || document.documentElement).appendChild(style);
    }

    function isBlockParent(el) {
      let display = '';
      try { display = window.getComputedStyle(el).display; } catch (e) {}
      return ['inline', 'inline-flex', 'contents', 'ruby', 'ruby-text', 'none'].indexOf(display) < 0;
    }

    function collectItems() {
      const items = [];
      const body = document.body;
      if (!body) return items;

      function walk(el) {
        const tag = el.tagName ? el.tagName.toUpperCase() : '';
        if (SKIP_TAGS[tag]) return;
        if (el.id === 'vialingo-root') return;
        if (el.hidden) return;
        if (el.getAttribute) {
          if (el.getAttribute('translate') === 'no') return;
          if (el.getAttribute('aria-hidden') === 'true' && tag !== 'BODY') return;
          const st = el.getAttribute('style');
          if (st && /display\s*:\s*none/i.test(st)) return;
        }
        if (el.classList && (el.classList.contains('vl-bi') || el.classList.contains('notranslate'))) return;
        if (el.isContentEditable) return;

        const children = el.childNodes;
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          if (child.nodeType === 3) {
            addTextNode(child);
          } else if (child.nodeType === 1) {
            walk(child);
          }
        }
      }

      function addTextNode(node) {
        const raw = node.nodeValue;
        if (!raw) return;
        const trimmed = raw.trim();
        if (!trimmed) return;
        if (raw.length > 20000) return;
        if (!isProbablyTranslatable(trimmed)) return;
        const lead = raw.match(/^\s*/)[0];
        const trail = raw.match(/\s*$/)[0];
        const coreRaw = raw.slice(lead.length, raw.length - trail.length);
        const core = coreRaw.replace(/\s+/g, ' ').trim();
        if (!core) return;
        items.push({ node: node, original: raw, lead: lead, trail: trail, text: core, uid: -1, biNode: null, applied: false });
      }

      walk(body);
      return items;
    }

    function applyItem(item, translation) {
      if (!item || !item.node || !item.node.isConnected) return;
      if (state.mode === 'replace') {
        item.node.nodeValue = item.lead + translation + item.trail;
        item.applied = true;
        return;
      }
      const parent = item.node.parentElement;
      if (!parent) return;
      const span = document.createElement('span');
      span.className = 'vl-bi' + (isBlockParent(parent) ? ' vl-bi-block' : '');
      span.setAttribute('data-vl-bi', '1');
      span.setAttribute('translate', 'no');
      span.textContent = translation;
      if (item.node.nextSibling) parent.insertBefore(span, item.node.nextSibling);
      else parent.appendChild(span);
      item.biNode = span;
      item.applied = true;
      state.inserted.push(span);
    }

    function restore() {
      for (let i = 0; i < state.items.length; i++) {
        const item = state.items[i];
        if (item.biNode && item.biNode.parentNode) {
          try { item.biNode.parentNode.removeChild(item.biNode); } catch (e) {}
        }
        if (item.applied && state.mode === 'replace' && item.node) {
          try { item.node.nodeValue = item.original; } catch (e) {}
        }
      }
      state.items = [];
      state.inserted = [];
      state.status = 'idle';
      state.total = 0;
      state.done = 0;
      state.percent = 0;
      state.cancelled = false;
      state.lastError = '';
      state.token = null;
      state.phase = 'idle';
      state.batchIndex = 0;
      state.batchCount = 0;
      state.requestStartedAt = 0;
      state.activeSeconds = 0;
      state.providerName = '';
      emit();
    }

    function cancel() {
      if (state.token) state.token.abort();
    }

    async function start() {
      if (state.status === 'translating') return;
      if (state.status === 'done') restore();

      const cfg = APP_CONFIG;
      if (!cfg.targetLang) {
        state.lastError = '尚未选择翻译目标语言：请在面板「网页」标签选择「翻译为目标语言」，或先点「测速」检查引擎连接。';
        emit();
        return;
      }
      const provider = getActiveProvider();
      let preset = null;
      try { preset = ensureProviderConfigured(provider); } catch (e) {
        state.lastError = friendlyError(e);
        emit();
        return;
      }

      ensurePageStyle();
      const items = collectItems();
      if (!items.length) {
        state.lastError = '没有找到可翻译的文本（或页面文字为图片 / 代码）';
        emit();
        return;
      }

      state.items = items;
      state.mode = cfg.pageMode === 'replace' ? 'replace' : 'bilingual';
      state.status = 'translating';
      state.lastError = '';
      state.cancelled = false;
      state.total = items.length;
      state.done = 0;
      state.percent = 0;
      state.inserted = [];
      const token = makeCancelToken();
      state.token = token;
      state.phase = 'idle';
      state.batchIndex = 0;
      state.batchCount = 0;
      state.activeSeconds = 0;
      state.providerName = (provider && provider.name) || (preset && preset.name) || '';
      emit();

      // 去重：相同文本只翻译一次
      const uniqueTexts = [];
      const textToUid = new Map();
      const itemsByUid = new Map();
      for (let i = 0; i < items.length; i++) {
        const text = items[i].text;
        let u = textToUid.get(text);
        if (u === undefined) {
          u = uniqueTexts.length;
          textToUid.set(text, u);
          uniqueTexts.push(text);
          itemsByUid.set(u, []);
        }
        items[i].uid = u;
        itemsByUid.get(u).push(items[i]);
      }

      let fatalError = null;
      try {
        // MyMemory 等逐条串行请求的免费接口：拆小批次，让进度条每 3 段左右就能动一次
        const serialAdapter = preset && preset.adapter === 'mymemory';
        const batchChars = serialAdapter ? Math.min(cfg.advanced.batchChars, 450) : cfg.advanced.batchChars;
        const batchItems = serialAdapter ? Math.min(cfg.advanced.batchItems, 3) : cfg.advanced.batchItems;
        const chunks = chunkTextList(uniqueTexts, batchChars, batchItems);
        state.batchCount = chunks.length;
        for (let c = 0; c < chunks.length; c++) {
          if (token.aborted) break;
          const chunk = chunks[c];
          state.batchIndex = c + 1;
          state.phase = 'requesting';
          state.requestStartedAt = Date.now();
          state.activeSeconds = 0;
          emit();
          // 等接口返回期间每秒刷新一次“已等待 N 秒”，让用户知道不是进度条卡死
          const tick = setInterval(function () {
            state.activeSeconds = Math.floor((Date.now() - state.requestStartedAt) / 1000);
            emit();
          }, 1000);
          let translations;
          try {
            translations = await translateTextsWithProvider(provider, chunk, {
              sourceLang: 'auto',
              targetLang: cfg.targetLang,
              timeout: cfg.http.timeout,
              signal: token
            });
          } catch (e) {
            clearInterval(tick);
            if (token.aborted || (e && e.vlCode === 'ABORTED')) break;
            fatalError = e;
            break;
          }
          clearInterval(tick);
          state.activeSeconds = Math.floor((Date.now() - state.requestStartedAt) / 1000);
          if (token.aborted) break;
          state.phase = 'applying';
          for (let j = 0; j < chunk.length; j++) {
            const uid = textToUid.get(chunk[j]);
            const tr = translations[j];
            const list = itemsByUid.get(uid) || [];
            const sameAsSource = String(tr).trim() === String(chunk[j]).trim();
            for (let k = 0; k < list.length; k++) {
              // 双语模式下，接口原样返回（如该段本来就是目标语言）时不再重复插入一段原文
              if (!(state.mode === 'bilingual' && sameAsSource)) applyItem(list[k], tr);
              state.done++;
            }
          }
          state.percent = state.total ? Math.min(100, Math.round(state.done / state.total * 100)) : 100;
          emit();
          // 让出主线程，保持页面可响应
          await sleep(16);
        }
      } catch (e) {
        fatalError = e;
      }

      state.token = null;
      state.phase = 'idle';
      if (fatalError) {
        state.lastError = friendlyError(fatalError);
        logError('网页翻译失败：', fatalError);
      }
      if (token.aborted) {
        state.cancelled = true;
        state.status = state.done > 0 ? 'done' : 'idle';
        if (state.done === 0) { state.items = []; state.inserted = []; }
      } else {
        state.status = state.done > 0 ? 'done' : 'idle';
        if (state.done > 0) state.percent = 100;
      }
      emit();
    }

    function hasTranslated() { return state.status === 'done' && state.done > 0; }

    function clearError() {
      if (state.status === 'translating' || !state.lastError) return;
      state.lastError = '';
      emit();
    }

    return {
      getState: getState,
      subscribe: subscribe,
      start: start,
      cancel: cancel,
      restore: restore,
      clearError: clearError,
      hasTranslated: hasTranslated
    };
  })();