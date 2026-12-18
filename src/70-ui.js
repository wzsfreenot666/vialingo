/* ============================================================================
   * 70 - UI：Shadow DOM 悬浮球 / 面板（网页 · 引擎 · 设置）/ 划词气泡 / 结果抽屉
   * ========================================================================== */

  const VLUI = (function () {
    const ui = {
      host: null, shadow: null, app: null,
      ball: null, bubble: null, mask: null, panel: null, panelBody: null,
      sheet: null, sheetTitle: null, sheetBody: null, sheetActions: null,
      toast: null, toastTimer: null,
      tabEls: {},
      panelOpen: false,
      activeTab: 'page',
      lastTab: null,
      presetPickerOpen: false,
      editingProvider: null, // { mode, presetId, providerId?, values }
      formError: '',
      formTest: { status: 'idle', message: '' },
      confirmDeleteId: null,
      testingId: null,
      testingAll: false,
      providerResults: {},
      overseasOpen: false,
      configIoText: '',
      importError: '',
      bubbleData: null,
      lastBubbleTap: 0,
      sheetState: { open: false, text: '', translation: '', error: '', loading: false, providerName: '' },
      sheetReqId: 0,
      drag: null,
      lastBallHandledAt: 0,
      panelOpenedAt: 0,
      themeMedia: null
    };

    // 悬浮球尺寸：42px 圆；停靠屏幕边缘时向屏幕外藏 14px，可见宽度 28px ≈ 2/3 圆
    const BALL_SIZE = 42;
    const BALL_PEEK = 14;
    const BALL_TAP_SLOP = 14; // 手指轻微抖动不超过 14px 仍视为“点按”，避免点不动
    const BALL_DEFAULT_Y = 0.68;

    /* ------------------------------ 小工具 ------------------------------ */

    function sectionTitle(text) {
      return h('div', { class: 'vl-section-title' }, text);
    }

    function infoRow(k, v) {
      return h('div', { class: 'vl-row', style: { justifyContent: 'space-between', alignItems: 'flex-start', padding: '4px 0', fontSize: '13px', gap: '12px' } },
        h('span', { class: 'vl-hint', style: { flexShrink: '0' } }, k),
        h('span', { style: { flex: '1', textAlign: 'right', wordBreak: 'break-all' } }, v));
    }

    function makeSwitch(labelText, checked, onChange) {
      const input = h('input', { type: 'checkbox' });
      input.checked = !!checked;
      input.addEventListener('change', function () { onChange(!!input.checked); });
      return h('label', { class: 'vl-switch' }, h('span', null, labelText), input, h('span', { class: 'vl-switch-track' }));
    }

    function makeNumberRow(labelText, value, min, max, onChange) {
      const input = h('input', { class: 'vl-input', type: 'number', inputmode: 'numeric', min: String(min), max: String(max) });
      input.value = String(value);
      input.addEventListener('change', function () {
        let v = Number(input.value);
        if (!isFinite(v)) v = value;
        v = clamp(Math.round(v), min, max);
        input.value = String(v);
        onChange(v);
      });
      return h('div', { class: 'vl-col' }, h('div', { class: 'vl-label' }, labelText), input);
    }

    function showToast(msg, duration) {
      if (!ui.toast) return;
      ui.toast.textContent = msg;
      ui.toast.classList.add('vl-show');
      clearTimeout(ui.toastTimer);
      ui.toastTimer = setTimeout(function () { ui.toast.classList.remove('vl-show'); }, duration || 2400);
    }

    function formatMs(ms) {
      const n = Math.max(0, Number(ms) || 0);
      if (n < 1000) return Math.round(n) + 'ms';
      return (n / 1000).toFixed(1) + 's';
    }

    function shortError(msg) {
      const s = String(msg || '未知错误').replace(/\s+/g, ' ').trim();
      return s.length > 160 ? s.slice(0, 157) + '…' : s;
    }

    function providerResultText(res) {
      if (!res) return '';
      if (res.ok) return '✓ 可用 · ' + formatMs(res.ms) + ' · ' + truncate(res.text || '', 60);
      return '✗ 不可用 · ' + formatMs(res.ms) + ' · ' + shortError(res.error);
    }

    function paintProviderResult(info, tr) {
      if (!tr) return;
      if (tr.pending) {
        info.appendChild(h('div', { class: 'vl-loading', style: { padding: '4px 0 0', fontSize: '12px' } },
          h('span', { class: 'vl-spinner' }), tr.text || '正在测速…'));
      } else {
        info.appendChild(h('div', { class: tr.ok ? 'vl-success' : 'vl-error', style: { marginTop: '6px' } }, tr.text || ''));
      }
    }

    async function runAllProviderTests() {
      if (ui.testingAll || ui.testingId) return;
      const list = (APP_CONFIG ? APP_CONFIG.providers : []).slice();
      const runnable = [];
      list.forEach(function (p) {
        const chk = checkProviderConfig(p);
        if (!chk.ok) {
          ui.providerResults[p.id] = { ok: false, text: '✗ 未配置：请先编辑并填写 ' + chk.missing.join('、') };
        } else {
          ui.providerResults[p.id] = { pending: true, text: '正在测速（最多等待 12 秒）…' };
          runnable.push(p);
        }
      });
      ui.testingAll = true;
      renderPanel();
      let okCount = 0;
      await Promise.all(runnable.map(async function (p) {
        const res = await testProviderConnection(p, APP_CONFIG.targetLang, { timeout: 12000 });
        if (res.ok) okCount++;
        ui.providerResults[p.id] = { ok: !!res.ok, text: providerResultText(res) };
        if (ui.panelOpen && ui.activeTab === 'providers' && !ui.editingProvider && !ui.presetPickerOpen) renderPanel();
      }));
      ui.testingAll = false;
      if (ui.panelOpen) {
        if (ui.activeTab === 'providers' && !ui.editingProvider && !ui.presetPickerOpen) renderPanel();
        else if (ui.activeTab === 'page') renderPanel();
      }
      showToast(runnable.length ? ('测速完成：' + okCount + ' / ' + runnable.length + ' 个可用') : '没有可测速的引擎（请先填写必填项）');
    }

    /* ------------------------------ 主题与悬浮球位置 ------------------------------ */

    function effectiveTheme() {
      const t = APP_CONFIG ? APP_CONFIG.theme : 'auto';
      if (t === 'dark') return 'dark';
      if (t === 'light') return 'light';
      return (ui.themeMedia && ui.themeMedia.matches) ? 'dark' : 'light';
    }
    function applyTheme() {
      if (ui.app) ui.app.dataset.theme = effectiveTheme();
    }

    function viewportSize() {
      const docEl = document.documentElement;
      return {
        w: Math.max(1, window.innerWidth || (docEl && docEl.clientWidth) || 360),
        h: Math.max(1, window.innerHeight || (docEl && docEl.clientHeight) || 640)
      };
    }

    function dockedGeometry(side, y) {
      const vp = viewportSize();
      side = side === 'left' ? 'left' : 'right';
      const maxTop = Math.max(6, vp.h - BALL_SIZE - 6);
      const top = Math.round(clamp(clamp(Number(y), 0, 1) * (vp.h - BALL_SIZE), 6, maxTop));
      const left = side === 'left' ? -BALL_PEEK : vp.w - BALL_SIZE + BALL_PEEK;
      return { left: left, top: top, side: side };
    }

    /** 把悬浮球停靠到屏幕左/右边缘，只露出约 2/3 个圆 */
    function positionBall() {
      if (!ui.ball) return;
      let side = 'right';
      let y = BALL_DEFAULT_Y;
      const bp = APP_CONFIG && APP_CONFIG.ballPos;
      if (bp && (bp.side === 'left' || bp.side === 'right')) side = bp.side;
      if (bp && typeof bp.y === 'number' && isFinite(bp.y)) y = bp.y;
      const geo = dockedGeometry(side, y);
      ui.ball.dataset.side = geo.side;
      ui.ball.classList.remove('vl-dragging');
      ui.ball.style.left = geo.left + 'px';
      ui.ball.style.top = geo.top + 'px';
    }

    function togglePanelFromBall() {
      if (ui.panelOpen) closePanel();
      else openPanel();
    }

    /* ------------------------------ 面板开关 ------------------------------ */

    function syncMask() {
      if (!ui.mask) return;
      if (ui.panelOpen || ui.sheetState.open) ui.mask.classList.add('vl-open');
      else ui.mask.classList.remove('vl-open');
    }

    function openPanel(tab) {
      if (ui.sheetState.open) closeSheet();
      if (tab) ui.activeTab = tab;
      ui.panelOpen = true;
      ui.panelOpenedAt = Date.now();
      hideSelectionBubble();
      ui.panel.classList.add('vl-open');
      // 部分老 WebView 上 class 切换后的 transition/transform 不生效：同步写内联样式兜底
      ui.panel.style.webkitTransform = 'translate(-50%, 0)';
      ui.panel.style.transform = 'translate(-50%, 0)';
      syncMask();
      try {
        renderPanel();
      } catch (e) {
        logError('渲染面板失败：', e);
        if (ui.panelBody) {
          ui.panelBody.textContent = '';
          const errBox = document.createElement('div');
          errBox.className = 'vl-error';
          errBox.textContent = '面板渲染出错：' + (e && e.message ? e.message : e);
          ui.panelBody.appendChild(errBox);
        }
      }
    }

    function closePanel() {
      ui.panelOpen = false;
      ui.editingProvider = null;
      ui.presetPickerOpen = false;
      ui.formError = '';
      ui.formTest = { status: 'idle', message: '' };
      ui.confirmDeleteId = null;
      ui.overseasOpen = false;
      ui.panel.classList.remove('vl-open');
      ui.panel.style.webkitTransform = '';
      ui.panel.style.transform = '';
      syncMask();
      ui.lastTab = null;
    }

    function closeSheet() {
      ui.sheetReqId++;
      ui.sheetState.open = false;
      if (ui.sheet) ui.sheet.classList.remove('vl-open');
      syncMask();
      renderSheet();
    }

    /* ------------------------------ 划词气泡 ------------------------------ */

    function showSelectionBubble(data) {
      if (!ui.bubble) return;
      if (ui.panelOpen || ui.sheetState.open) { hideSelectionBubble(); return; }
      ui.bubbleData = data;
      const rect = data.rect;
      const bw = 48, bh = 44;
      let left = clamp(rect.right - 16, 8, Math.max(8, window.innerWidth - bw - 8));
      let top = rect.bottom + 8;
      if (top + bh + 8 > window.innerHeight) top = rect.top - bh - 8;
      if (top < 8) top = Math.min(window.innerHeight - bh - 8, rect.bottom + 8);
      ui.bubble.style.left = left + 'px';
      ui.bubble.style.top = top + 'px';
      ui.bubble.classList.add('vl-show');
    }

    function hideSelectionBubble() {
      if (ui.bubble) ui.bubble.classList.remove('vl-show');
    }

    function translateSelection(text) {
      text = String(text || '').trim();
      if (!text) return;
      const cfg = APP_CONFIG;
      const provider = getActiveProvider();
      const reqId = ++ui.sheetReqId;
      ui.sheetState = { open: true, text: text, translation: '', error: '', loading: true, providerName: provider ? (provider.name || provider.preset) : '' };
      ui.sheet.classList.add('vl-open');
      syncMask();
      renderSheet();
      translateSingle(text, { targetLang: cfg.targetLang }).then(function (res) {
        if (reqId !== ui.sheetReqId) return;
        ui.sheetState.loading = false;
        ui.sheetState.translation = res.text;
        ui.sheetState.providerName = res.provider ? res.provider.name : '';
        renderSheet();
      }, function (err) {
        if (reqId !== ui.sheetReqId) return;
        ui.sheetState.loading = false;
        ui.sheetState.error = friendlyError(err);
        renderSheet();
      });
    }

    function renderSheet() {
      if (!ui.sheet) return;
      const s = ui.sheetState;
      ui.sheetTitle.textContent = '';
      ui.sheetTitle.appendChild(document.createTextNode('划词翻译'));
      if (s.providerName) ui.sheetTitle.appendChild(h('span', { class: 'vl-badge' }, s.providerName));

      ui.sheetBody.textContent = '';
      if (s.text) ui.sheetBody.appendChild(h('div', { class: 'vl-source-text' }, s.text));
      if (s.loading) {
        ui.sheetBody.appendChild(h('div', { class: 'vl-loading' }, h('span', { class: 'vl-spinner' }), '正在翻译…'));
      } else if (s.error) {
        ui.sheetBody.appendChild(h('div', { class: 'vl-error' }, s.error));
      } else if (s.translation) {
        ui.sheetBody.appendChild(h('div', { class: 'vl-result-text' }, s.translation));
      }

      ui.sheetActions.textContent = '';
      if (s.loading) {
        ui.sheetActions.appendChild(h('button', { class: 'vl-btn vl-btn-ghost', type: 'button', onclick: closeSheet }, '取消'));
      } else if (s.error) {
        ui.sheetActions.appendChild(h('button', { class: 'vl-btn vl-btn-primary', type: 'button', onclick: function () { translateSelection(s.text); } }, '重试'));
        ui.sheetActions.appendChild(h('button', { class: 'vl-btn', type: 'button', onclick: function () { closeSheet(); openPanel('providers'); } }, '检查设置'));
        ui.sheetActions.appendChild(h('button', { class: 'vl-btn vl-btn-ghost', type: 'button', onclick: closeSheet }, '关闭'));
      } else {
        ui.sheetActions.appendChild(h('button', { class: 'vl-btn vl-btn-primary', type: 'button', onclick: async function () {
          const ok = await copyText(s.translation || '');
          showToast(ok ? '已复制译文' : '复制失败，请长按译文手动复制');
        } }, '复制'));
        ui.sheetActions.appendChild(h('button', { class: 'vl-btn', type: 'button', onclick: function () { speakText(s.translation, APP_CONFIG.targetLang); } }, '朗读'));
        ui.sheetActions.appendChild(h('button', { class: 'vl-btn vl-btn-ghost', type: 'button', onclick: closeSheet }, '关闭'));
      }
    }

    function speakText(text, lang) {
      try {
        if (!text || typeof window.speechSynthesis === 'undefined' || typeof window.SpeechSynthesisUtterance === 'undefined') {
          showToast('当前浏览器不支持朗读');
          return;
        }
        window.speechSynthesis.cancel();
        const u = new window.SpeechSynthesisUtterance(text);
        u.lang = lang || 'zh-CN';
        window.speechSynthesis.speak(u);
        showToast('开始朗读');
      } catch (e) {
        showToast('朗读失败');
      }
    }

    /* ------------------------------ 页签一：网页 ------------------------------ */

    function renderPageTab(frag) {
      const cfg = APP_CONFIG;
      const st = PageTranslator.getState();
      const active = getActiveProvider();

      frag.appendChild(sectionTitle('翻译引擎'));
      const card1 = h('div', { class: 'vl-card' });

      const selP = h('select', { class: 'vl-select' });
      cfg.providers.forEach(function (p) {
        const o = document.createElement('option');
        o.value = p.id;
        const ok = checkProviderConfig(p).ok;
        o.textContent = (p.name || (getPreset(p.preset) || {}).name || p.id) + (ok ? '' : '（未配置）');
        if (p.id === cfg.activeProviderId) o.selected = true;
        selP.appendChild(o);
      });
      selP.addEventListener('change', function () {
        cfg.activeProviderId = selP.value;
        saveConfig();
        const np = getActiveProvider();
        PageTranslator.clearError();
        showToast('已切换引擎：' + (np ? np.name : ''));
        renderPanel();
      });
      card1.appendChild(h('div', { class: 'vl-col' }, h('div', { class: 'vl-label' }, '当前引擎', h('span', { class: 'vl-hint' }, active ? ((getPreset(active.preset) || {}).name || '') : '')), selP));

      // 目标语言：紧凑的下拉框 + “不选择目标语言”选项，避免选项文字重复把控件拉得很长
      const selL = h('select', { class: 'vl-select vl-select-sm' });
      buildLanguageOptions(selL, cfg.targetLang, false, { allowEmpty: true, emptyLabel: '不选择目标语言', compact: true });
      selL.addEventListener('change', function () {
        cfg.targetLang = selL.value;
        saveConfig();
        PageTranslator.clearError();
        renderPanel();
      });
      card1.appendChild(h('div', { class: 'vl-inline-field' },
        h('div', { class: 'vl-label' }, '翻译为目标语言'),
        selL));
      if (!cfg.targetLang) {
        card1.appendChild(h('div', { class: 'vl-note', style: { marginTop: '6px' } },
          '已取消选择目标语言：网页翻译和划词翻译会暂停，重新选择一种语言即可恢复。'));
      }

      // 当前引擎测速：不用切到“引擎”页也能快速判断接口是否连通
      const tr = active ? ui.providerResults[active.id] : null;
      const isPageTesting = !!(active && ui.testingId === active.id);
      const speedBtn = h('button', { class: 'vl-btn vl-btn-ghost vl-btn-small', type: 'button' }, isPageTesting ? '测速中…' : '测速连通性');
      if (isPageTesting || ui.testingAll) speedBtn.disabled = true;
      speedBtn.addEventListener('click', async function () {
        if (ui.testingId || ui.testingAll) return;
        const targetProvider = getActiveProvider();
        if (!targetProvider) { showToast('尚未选择翻译引擎'); return; }
        const chk = checkProviderConfig(targetProvider);
        if (!chk.ok) {
          ui.providerResults[targetProvider.id] = { ok: false, text: '✗ 请先到「引擎」页编辑并填写：' + chk.missing.join('、') };
          renderPanel();
          return;
        }
        ui.testingId = targetProvider.id;
        ui.providerResults[targetProvider.id] = { pending: true, text: '正在测速（最多等待 15 秒）…' };
        renderPanel();
        const res = await testProviderConnection(targetProvider, APP_CONFIG.targetLang, { timeout: 15000 });
        ui.testingId = null;
        ui.providerResults[targetProvider.id] = { ok: !!res.ok, text: providerResultText(res) };
        if (ui.panelOpen) renderPanel();
      });
      card1.appendChild(h('div', { class: 'vl-row', style: { marginTop: '10px', gap: '8px' } },
        h('div', { class: 'vl-hint vl-grow' }, '不确定免费接口通不通？点右侧测速（会翻译一句测试文本）'),
        speedBtn));
      if (tr) {
        const holder = h('div');
        paintProviderResult(holder, tr);
        card1.appendChild(holder);
      }
      frag.appendChild(card1);

      frag.appendChild(sectionTitle('网页翻译'));
      const card2 = h('div', { class: 'vl-card' });

      const seg = h('div', { class: 'vl-seg' });
      const segBi = h('button', { class: 'vl-seg-item' + (cfg.pageMode === 'bilingual' ? ' vl-active' : ''), type: 'button' }, '双语对照');
      const segRe = h('button', { class: 'vl-seg-item' + (cfg.pageMode === 'replace' ? ' vl-active' : ''), type: 'button' }, '替换原文');
      segBi.addEventListener('click', function () { if (cfg.pageMode !== 'bilingual') { cfg.pageMode = 'bilingual'; saveConfig(); renderPanel(); } });
      segRe.addEventListener('click', function () { if (cfg.pageMode !== 'replace') { cfg.pageMode = 'replace'; saveConfig(); renderPanel(); } });
      seg.appendChild(segBi); seg.appendChild(segRe);
      card2.appendChild(h('div', { class: 'vl-col' }, h('div', { class: 'vl-label' }, '显示方式'), seg));

      const primary = h('button', { class: 'vl-btn vl-btn-primary vl-btn-block', type: 'button' });
      if (st.status === 'translating') {
        primary.textContent = '取消翻译';
        primary.addEventListener('click', function () { PageTranslator.cancel(); });
      } else if (st.done > 0) {
        primary.textContent = '重新翻译此页';
        primary.addEventListener('click', function () { PageTranslator.start(); });
      } else {
        primary.textContent = cfg.pageMode === 'bilingual' ? '翻译此页 · 双语对照' : '翻译此页 · 替换原文';
        primary.addEventListener('click', function () { PageTranslator.start(); });
      }
      if (st.status !== 'translating' && !cfg.targetLang) primary.disabled = true;
      card2.appendChild(primary);

      if (!cfg.targetLang) {
        card2.appendChild(h('div', { class: 'vl-note', style: { marginTop: '8px' } },
          '请先在上方选择「翻译为目标语言」（当前为“不选择目标语言”），选择后才能开始翻译。'));
      }

      if (st.status === 'translating') {
        card2.appendChild(h('div', { class: 'vl-progress' }, h('div', { class: 'vl-progress-bar', style: { width: st.percent + '%' } })));
        card2.appendChild(h('div', { class: 'vl-note', style: { marginTop: '6px' } }, '正在翻译 ' + st.done + ' / ' + st.total + ' 段（' + st.percent + '%）· ' + (st.providerName || (active ? active.name : ''))));
        let phaseNote = '正在准备文本…';
        if (st.phase === 'requesting') {
          phaseNote = '正在等待第 ' + st.batchIndex + ' / ' + st.batchCount + ' 批响应（已等待 ' + st.activeSeconds + ' 秒；进度每批返回后更新一次）';
        } else if (st.phase === 'applying') {
          phaseNote = '第 ' + st.batchIndex + ' / ' + st.batchCount + ' 批已返回，正在把译文写入页面…';
        }
        card2.appendChild(h('div', { class: 'vl-note', style: { marginTop: '4px' } }, phaseNote));
        if (st.phase === 'requesting' && st.activeSeconds >= 8) {
          card2.appendChild(h('div', { class: 'vl-error', style: { marginTop: '6px' } },
            '当前批次等待较久：可能是网络不可达、接口不支持跨域（CORS）或免费额度限流。可先点「取消翻译」，再到「引擎」页点「一键测速」诊断，或换一个引擎。'));
        }
      } else if (st.done > 0) {
        card2.appendChild(h('div', { class: 'vl-note', style: { marginTop: '8px' } }, st.cancelled ? ('已取消，已翻译 ' + st.done + ' / ' + st.total + ' 段') : ('已完成：共 ' + st.done + ' 段')));
        card2.appendChild(h('div', { class: 'vl-btn-row', style: { marginTop: '8px' } },
          h('button', { class: 'vl-btn vl-btn-ghost', type: 'button', onclick: function () { PageTranslator.restore(); showToast('已还原原文'); renderPanel(); } }, '还原原文')));
      }
      if (st.lastError) card2.appendChild(h('div', { class: 'vl-error', style: { marginTop: '8px' } }, st.lastError));
      frag.appendChild(card2);

      frag.appendChild(h('div', { class: 'vl-note', style: { margin: '4px 2px' } },
        '用法：在网页上长按选中一段文字，松手后会出现「译」气泡，点它即可翻译。网页翻译会按段落发给当前引擎，可在上方切换「双语对照 / 替换原文」。'));
    }

    /* ------------------------------ 页签二：引擎 ------------------------------ */

    function providerMetaText(p) {
      const preset = getPreset(p.preset) || {};
      const parts = [];
      if (preset.name && preset.name !== p.name) parts.push(preset.name);
      const model = p.model || (preset.defaults && preset.defaults.model) || '';
      if (model) parts.push(model);
      const base = p.baseUrl || (preset.defaults && preset.defaults.baseUrl) || '';
      if (base) {
        try { parts.push(base.replace(/^https?:\/\//, '').replace(/\/.*$/, '')); } catch (e) {}
      }
      return parts.join(' · ');
    }

    function renderProviderForm(frag) {
      const ed = ui.editingProvider;
      const preset = getPreset(ed.presetId);
      const isAdd = ed.mode === 'add';

      frag.appendChild(h('div', { class: 'vl-row', style: { marginBottom: '10px' } },
        h('button', { class: 'vl-btn vl-btn-ghost vl-btn-small', type: 'button', onclick: function () {
          ui.editingProvider = null; ui.formTest = { status: 'idle', message: '' }; ui.formError = ''; renderPanel(false);
        } }, '← 返回'),
        h('div', { class: 'vl-grow', style: { fontWeight: '700', fontSize: '15px' } }, (isAdd ? '添加引擎 · ' : '编辑引擎 · ') + preset.name)));

      const formCard = h('div', { class: 'vl-card' });

      // 显示名称
      const nameWrap = h('div', { class: 'vl-col' });
      nameWrap.appendChild(h('div', { class: 'vl-label' }, '显示名称'));
      const nameInput = h('input', { class: 'vl-input', type: 'text', autocomplete: 'off' });
      nameInput.value = ed.values.name || '';
      nameInput.addEventListener('input', function () { ed.values.name = nameInput.value; if (ui.formError) ui.formError = ''; });
      nameWrap.appendChild(nameInput);
      formCard.appendChild(nameWrap);

      // 预设字段
      (preset.fields || []).forEach(function (f) {
        const wrap = h('div', { class: 'vl-col' });
        wrap.appendChild(h('div', { class: 'vl-label' }, f.label, f.required ? h('span', { class: 'vl-badge' }, '必填') : h('span', { class: 'vl-hint' }, '可选')));
        const input = h('input', {
          class: 'vl-input',
          type: f.type === 'password' ? 'password' : 'text',
          placeholder: f.placeholder || '',
          autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false'
        });
        input.value = ed.values[f.key] === undefined || ed.values[f.key] === null ? '' : String(ed.values[f.key]);
        input.addEventListener('input', function () { ed.values[f.key] = input.value; if (ui.formError) ui.formError = ''; });
        wrap.appendChild(input);
        if (f.hint) wrap.appendChild(h('div', { class: 'vl-hint' }, f.hint));
        formCard.appendChild(wrap);
      });

      if (preset.note) formCard.appendChild(h('div', { class: 'vl-note', style: { marginTop: '2px' } }, preset.note));
      if (preset.docs) {
        formCard.appendChild(h('div', { style: { marginTop: '6px' } },
          h('a', { class: 'vl-link', href: preset.docs, target: '_blank', rel: 'noreferrer noopener', style: { color: 'var(--vl-accent)', fontSize: '12.5px', fontWeight: '600', textDecoration: 'none' } }, '获取 API Key / 官方文档 ↗')));
      }
      frag.appendChild(formCard);

      // 测试结果 / 表单错误
      if (ui.formTest.status === 'testing') {
        frag.appendChild(h('div', { class: 'vl-loading' }, h('span', { class: 'vl-spinner' }), '正在测试连接…'));
      } else if (ui.formTest.status === 'ok') {
        frag.appendChild(h('div', { class: 'vl-success', style: { margin: '0 2px 8px' } }, ui.formTest.message));
      } else if (ui.formTest.status === 'fail') {
        frag.appendChild(h('div', { class: 'vl-error', style: { margin: '0 2px 8px' } }, ui.formTest.message));
      }
      if (ui.formError) frag.appendChild(h('div', { class: 'vl-error', style: { margin: '0 2px 8px' } }, ui.formError));

      function buildFromForm() {
        const p = { id: ed.values.id || uid('p'), preset: ed.presetId, name: (ed.values.name || '').trim() || preset.name };
        (preset.fields || []).forEach(function (f) {
          const v = ed.values[f.key];
          p[f.key] = v === undefined || v === null ? '' : String(v).trim();
        });
        return p;
      }

      const testBtn = h('button', { class: 'vl-btn', type: 'button' }, ui.formTest.status === 'testing' ? '测试中…' : '测试连接');
      if (ui.formTest.status === 'testing') testBtn.disabled = true;
      testBtn.addEventListener('click', async function () {
        const tmp = buildFromForm();
        const chk = checkProviderConfig(tmp);
        if (!chk.ok) {
          ui.formTest = { status: 'fail', message: '请先填写：' + chk.missing.join('、') };
          renderPanel();
          return;
        }
        ui.formError = '';
        ui.formTest = { status: 'testing', message: '' };
        renderPanel();
        const res = await testProviderConnection(tmp, APP_CONFIG.targetLang);
        ui.formTest = res.ok
          ? { status: 'ok', message: '✓ 连接成功（' + (res.ms / 1000).toFixed(1) + 's）：' + res.text }
          : { status: 'fail', message: '✗ 连接失败：' + res.error };
        renderPanel();
      });

      const saveBtn = h('button', { class: 'vl-btn vl-btn-primary', type: 'button' }, '保存');
      saveBtn.addEventListener('click', function () {
        const p = buildFromForm();
        const chk = checkProviderConfig(p);
        if (!chk.ok) {
          ui.formError = '请填写必填项：' + chk.missing.join('、');
          renderPanel();
          return;
        }
        const cfg = APP_CONFIG;
        if (ed.mode === 'add') {
          cfg.providers.push(p);
          cfg.activeProviderId = p.id;
        } else {
          let idx = -1;
          for (let i = 0; i < cfg.providers.length; i++) if (cfg.providers[i].id === p.id) idx = i;
          if (idx >= 0) cfg.providers[idx] = p;
        }
        saveConfig(cfg);
        ui.editingProvider = null;
        ui.formTest = { status: 'idle', message: '' };
        ui.formError = '';
        renderPanel(false);
        showToast('已保存引擎：' + p.name);
      });

      frag.appendChild(h('div', { class: 'vl-btn-row' }, testBtn, saveBtn));
    }

    function startAddProvider(preset) {
      const values = { id: uid('p'), name: preset.name };
      (preset.fields || []).forEach(function (f) {
        values[f.key] = (preset.defaults && preset.defaults[f.key] !== undefined) ? preset.defaults[f.key] : '';
      });
      ui.editingProvider = { mode: 'add', presetId: preset.id, values: values };
      ui.presetPickerOpen = false;
      ui.formTest = { status: 'idle', message: '' };
      ui.formError = '';
      renderPanel(false);
    }

    function renderPresetPicker(frag) {
      frag.appendChild(h('div', { class: 'vl-row', style: { marginBottom: '10px' } },
        h('button', { class: 'vl-btn vl-btn-ghost vl-btn-small', type: 'button', onclick: function () { ui.presetPickerOpen = false; renderPanel(false); } }, '← 返回'),
        h('div', { class: 'vl-grow', style: { fontWeight: '700', fontSize: '15px' } }, '选择服务商 / 接口类型')));

      frag.appendChild(h('div', { class: 'vl-note', style: { margin: '0 2px 6px' } },
        '按个人使用便捷度排序：优先展示国内直连、免费额度 / 免密钥接口；海外服务默认折叠，可按需展开。'));

      const cnList = getPresetsByTier('cn');
      const freeList = getPresetsByTier('free');
      const globalList = getPresetsByTier('global');

      function appendPresetList(list) {
        list.forEach(function (p) {
          const btn = h('button', { class: 'vl-preset-item', type: 'button' },
            h('div', { class: 'vl-preset-name' }, p.name, ' ', h('span', { class: 'vl-badge' }, p.badge || p.tag || '')),
            h('div', { class: 'vl-preset-note' }, p.note || ''));
          btn.addEventListener('click', function () { startAddProvider(p); });
          frag.appendChild(btn);
        });
      }

      frag.appendChild(sectionTitle('推荐 · 国内直连（' + cnList.length + ' 个，按便捷度排序）'));
      appendPresetList(cnList);

      frag.appendChild(sectionTitle('免费额度 / 免密钥 / 开源（' + freeList.length + ' 个，按便捷度排序）'));
      appendPresetList(freeList);

      // 国内无法直连/通常不可用的海外服务：默认折叠，点击展开
      const foldBtn = h('button', { class: 'vl-preset-fold' + (ui.overseasOpen ? ' vl-open' : ''), type: 'button', 'aria-expanded': ui.overseasOpen ? 'true' : 'false' },
        h('span', null, (ui.overseasOpen ? '▾ ' : '▸ ') + '海外服务（国内直连通常不可用）'),
        h('span', { class: 'vl-badge vl-badge-warn' }, String(globalList.length) + ' 个'));
      foldBtn.addEventListener('click', function () {
        ui.overseasOpen = !ui.overseasOpen;
        renderPanel(false);
      });
      frag.appendChild(foldBtn);
      if (ui.overseasOpen) {
        frag.appendChild(sectionTitle('海外服务 · 已展开（' + globalList.length + ' 个，按便捷度排序）'));
        appendPresetList(globalList);
      } else {
        frag.appendChild(h('div', { class: 'vl-note', style: { margin: '4px 2px 10px' } },
          '已折叠 ' + globalList.length + ' 个海外服务（OpenAI、Gemini、Claude、Groq、OpenRouter、Google 免费接口等），点击上方按钮展开查看或添加。'));
      }
    }

    function renderProvidersTab(frag) {
      if (ui.editingProvider) { renderProviderForm(frag); return; }
      if (ui.presetPickerOpen) { renderPresetPicker(frag); return; }

      const cfg = APP_CONFIG;
      const testAllBtn = h('button', { class: 'vl-btn vl-btn-small', type: 'button' }, ui.testingAll ? '测速中…' : '一键测速');
      if (ui.testingAll || ui.testingId) testAllBtn.disabled = true;
      testAllBtn.addEventListener('click', function () { runAllProviderTests(); });
      frag.appendChild(h('div', { class: 'vl-row', style: { margin: '4px 0 10px', gap: '6px' } },
        h('div', { class: 'vl-grow', style: { fontWeight: '700', fontSize: '15px' } }, '已添加的引擎（' + cfg.providers.length + '）'),
        testAllBtn,
        h('button', { class: 'vl-btn vl-btn-primary vl-btn-small', type: 'button', onclick: function () { ui.presetPickerOpen = true; ui.overseasOpen = false; renderPanel(false); } }, '＋ 添加引擎')));

      cfg.providers.forEach(function (p) {
        const preset = getPreset(p.preset) || { name: p.preset, tag: '' };
        const chk = checkProviderConfig(p);
        const isActive = p.id === cfg.activeProviderId;
        const isTesting = ui.testingId === p.id;

        const nameRow = h('div', { class: 'vl-provider-name' },
          p.name || preset.name,
          preset.tag ? h('span', { class: 'vl-badge' }, preset.tag) : null);
        if (isActive) nameRow.appendChild(h('span', { class: 'vl-badge vl-badge-ok' }, '当前'));
        if (!chk.ok) nameRow.appendChild(h('span', { class: 'vl-badge vl-badge-warn' }, '未配置'));

        const info = h('div', { class: 'vl-provider-info' });
        info.appendChild(nameRow);
        const metaText = providerMetaText(p);
        if (metaText) info.appendChild(h('div', { class: 'vl-provider-meta' }, metaText));

        const actions = h('div', { class: 'vl-provider-actions' });
        if (!isActive) {
          actions.appendChild(h('button', { class: 'vl-btn vl-btn-small', type: 'button', onclick: function () {
            cfg.activeProviderId = p.id; saveConfig(); renderPanel(); showToast('已设为当前引擎');
          } }, '设为当前'));
        }
        actions.appendChild(h('button', { class: 'vl-btn vl-btn-small', type: 'button', onclick: function () {
          ui.editingProvider = { mode: 'edit', presetId: p.preset, providerId: p.id, values: deepClone(p) };
          ui.formTest = { status: 'idle', message: '' };
          ui.formError = '';
          renderPanel(false);
        } }, '编辑'));
        const tBtn = h('button', { class: 'vl-btn vl-btn-small', type: 'button' }, isTesting ? '测速中…' : '测速');
        if (isTesting || ui.testingAll) tBtn.disabled = true;
        tBtn.addEventListener('click', async function () {
          if (ui.testingId || ui.testingAll) return;
          const chk2 = checkProviderConfig(p);
          if (!chk2.ok) {
            ui.providerResults[p.id] = { ok: false, text: '✗ 请先编辑并填写：' + chk2.missing.join('、') };
            renderPanel();
            return;
          }
          ui.testingId = p.id;
          ui.providerResults[p.id] = { pending: true, text: '正在测速（最多等待 15 秒）…' };
          renderPanel();
          const res = await testProviderConnection(p, cfg.targetLang, { timeout: 15000 });
          ui.testingId = null;
          ui.providerResults[p.id] = { ok: !!res.ok, text: providerResultText(res) };
          if (ui.panelOpen) renderPanel();
        });
        actions.appendChild(tBtn);
        const confirming = ui.confirmDeleteId === p.id;
        actions.appendChild(h('button', { class: 'vl-btn vl-btn-small vl-btn-danger', type: 'button', onclick: function () {
          if (ui.confirmDeleteId !== p.id) {
            ui.confirmDeleteId = p.id;
            renderPanel();
            setTimeout(function () {
              if (ui.confirmDeleteId === p.id) { ui.confirmDeleteId = null; if (ui.panelOpen && ui.activeTab === 'providers' && !ui.editingProvider) renderPanel(); }
            }, 3200);
            return;
          }
          cfg.providers = cfg.providers.filter(function (x) { return x.id !== p.id; });
          if (!cfg.providers.length) cfg.providers = createDefaultProviders();
          let stillThere = false;
          for (let i = 0; i < cfg.providers.length; i++) if (cfg.providers[i].id === cfg.activeProviderId) stillThere = true;
          if (!stillThere) cfg.activeProviderId = cfg.providers[0].id;
          delete ui.providerResults[p.id];
          saveConfig(cfg);
          ui.confirmDeleteId = null;
          renderPanel();
          showToast('已删除引擎');
        } }, confirming ? '确认删除？' : '删除'));

        info.appendChild(actions);
        paintProviderResult(info, ui.providerResults[p.id]);

        frag.appendChild(h('div', { class: 'vl-provider' + (isActive ? ' vl-provider-active' : '') }, info));
      });

      frag.appendChild(h('div', { class: 'vl-note', style: { margin: '10px 2px' } },
        '· 「一键测速」会并发向每个已配置引擎发送一句测试文本（最多等 12 秒/个），结果会显示耗时与译文/失败原因；测速失败不代表一定欠费，也可能是网络不可达、CORS 跨域被拦截或免费额度限流。\n· API Key 只保存在本机浏览器中；分享脚本或截图前请先删除自己的密钥。\n· 部分接口不支持浏览器跨域（CORS），会提示网络请求失败，可换支持跨域的接口或在「设置 → 高级」配置 CORS 代理。'));
    }

    /* ------------------------------ 页签三：设置 ------------------------------ */

    function renderSettingsTab(frag) {
      const cfg = APP_CONFIG;

      frag.appendChild(sectionTitle('使用偏好'));
      const pref = h('div', { class: 'vl-card' });
      pref.appendChild(makeSwitch('划词翻译（选中文字后弹出「译」气泡）', cfg.selectionEnabled, function (v) {
        cfg.selectionEnabled = v; saveConfig();
        if (!v) hideSelectionBubble();
      }));

      const themeSeg = h('div', { class: 'vl-seg' });
      [['auto', '跟随系统'], ['light', '浅色'], ['dark', '深色']].forEach(function (pair) {
        const b = h('button', { class: 'vl-seg-item' + (cfg.theme === pair[0] ? ' vl-active' : ''), type: 'button' }, pair[1]);
        b.addEventListener('click', function () {
          if (cfg.theme === pair[0]) return;
          cfg.theme = pair[0]; saveConfig(); applyTheme(); renderPanel();
        });
        themeSeg.appendChild(b);
      });
      pref.appendChild(h('div', { class: 'vl-col', style: { marginTop: '8px' } }, h('div', { class: 'vl-label' }, '界面主题'), themeSeg));
      frag.appendChild(pref);

      frag.appendChild(sectionTitle('高级设置'));
      const adv = h('div', { class: 'vl-card' });
      adv.appendChild(makeNumberRow('请求超时（秒）', Math.round(cfg.http.timeout / 1000), 5, 300, function (v) { cfg.http.timeout = v * 1000; saveConfig(); }));
      adv.appendChild(makeNumberRow('每批最大字符数', cfg.advanced.batchChars, 200, 6000, function (v) { cfg.advanced.batchChars = v; saveConfig(); }));
      adv.appendChild(makeNumberRow('每批最大段数', cfg.advanced.batchItems, 1, 100, function (v) { cfg.advanced.batchItems = v; saveConfig(); }));

      const proxyInput = h('input', { class: 'vl-input', type: 'text', placeholder: 'https://你的代理/?url={url}', autocomplete: 'off', spellcheck: 'false' });
      proxyInput.value = cfg.http.proxy || '';
      proxyInput.addEventListener('change', function () {
        cfg.http.proxy = proxyInput.value.trim();
        saveConfig();
        showToast(cfg.http.proxy ? '已保存 CORS 代理' : '已关闭 CORS 代理');
      });
      adv.appendChild(h('div', { class: 'vl-col' },
        h('div', { class: 'vl-label' }, 'CORS 代理（可选）'),
        proxyInput,
        h('div', { class: 'vl-hint' }, '遇到“网络请求失败 / 跨域”提示时使用：填带 {url} 占位符的代理地址，脚本会把 API 地址编码后填进去。')));
      adv.appendChild(h('div', { class: 'vl-btn-row', style: { marginTop: '8px' } },
        h('button', { class: 'vl-btn vl-btn-ghost vl-btn-small', type: 'button', onclick: function () { clearTranslationCache(); showToast('已清空翻译缓存'); renderPanel(); } }, '清空翻译缓存（当前 ' + getCacheSize() + ' 条）')));
      frag.appendChild(adv);

      frag.appendChild(sectionTitle('配置迁移（Via 跨网站必看）'));
      const mig = h('div', { class: 'vl-card' });
      mig.appendChild(h('div', { class: 'vl-note' },
        'Via 没有 GM_setValue，设置靠 localStorage 保存，每个网站的设置互相独立。想让引擎在所有网站都生效：点「导出到文本框」，复制 JSON，粘贴到脚本源码顶部的 SOURCE_CONFIG = { ... } 里替换整个对象即可。'));
      const ta = h('textarea', { class: 'vl-textarea', placeholder: '点“导出到文本框”生成配置；或粘贴配置 JSON 后点“导入”' });
      ta.value = ui.configIoText || '';
      ta.addEventListener('input', function () { ui.configIoText = ta.value; });
      mig.appendChild(h('div', { style: { marginTop: '10px' } }, ta));
      const ioRow = h('div', { class: 'vl-btn-row', style: { marginTop: '8px' } });
      ioRow.appendChild(h('button', { class: 'vl-btn', type: 'button', onclick: function () {
        ui.configIoText = exportConfigText(); ta.value = ui.configIoText; ui.importError = ''; renderPanel();
      } }, '导出到文本框'));
      ioRow.appendChild(h('button', { class: 'vl-btn', type: 'button', onclick: async function () {
        const text = ui.configIoText || ta.value || exportConfigText();
        const ok = await copyText(text);
        showToast(ok ? '已复制配置 JSON（含密钥，请勿公开）' : '复制失败，请长按文本框手动复制');
      } }, '复制'));
      ioRow.appendChild(h('button', { class: 'vl-btn vl-btn-primary', type: 'button', onclick: function () {
        const text = ta.value || ui.configIoText;
        const r = importConfigText(text);
        if (!r.ok) { ui.importError = r.error; renderPanel(); return; }
        ui.importError = '';
        ui.configIoText = '';
        applyTheme();
        positionBall();
        renderPanel();
        showToast('配置导入成功');
      } }, '导入'));
      mig.appendChild(ioRow);
      if (ui.importError) mig.appendChild(h('div', { class: 'vl-error', style: { marginTop: '6px' } }, ui.importError));
      frag.appendChild(mig);

      frag.appendChild(h('div', { class: 'vl-btn-row', style: { marginBottom: '10px' } },
        h('button', { class: 'vl-btn vl-btn-danger', type: 'button', onclick: function () {
          resetLocalConfig();
          ui.configIoText = '';
          ui.importError = '';
          applyTheme();
          positionBall();
          renderPanel();
          showToast('已重置本域名设置（恢复为源码配置区 + 默认值）');
        } }, '重置本域名设置（回到源码配置区）')));

      frag.appendChild(sectionTitle('关于与环境'));
      const about = h('div', { class: 'vl-card' });
      about.appendChild(infoRow('版本', 'v' + SCRIPT_VERSION));
      about.appendChild(infoRow('运行环境', (typeof GM_xmlhttpRequest === 'function') ? '油猴增强环境（GM API 可用）' : 'Via / 页面上下文（@grant none）'));
      about.appendChild(infoRow('存储方式', StorageLayer.getMode() === 'localStorage' ? 'localStorage（仅当前网站有效）' : '内存（刷新后不保留）'));
      about.appendChild(infoRow('当前网站', location.hostname || '(无)'));
      const act = getActiveProvider();
      about.appendChild(infoRow('当前引擎', act ? (act.name || '') + ' · ' + (checkProviderConfig(act).ok ? '已配置' : '未配置') : '无'));
      about.appendChild(h('div', { class: 'vl-note', style: { marginTop: '8px' } }, 'ViaLingo · 译语 是 MIT 协议开源项目：github.com/wzsfreenot666/vialingo'));
      frag.appendChild(about);
    }

    /* ------------------------------ 面板渲染入口 ------------------------------ */

    function renderPanel(resetScroll) {
      if (!ui.panel) return;
      const body = ui.panelBody;
      const sameTab = ui.lastTab === ui.activeTab;
      const prevScroll = (resetScroll === true) ? 0 : (sameTab ? body.scrollTop : 0);
      ui.lastTab = ui.activeTab;
      body.textContent = '';
      const frag = document.createDocumentFragment();
      if (ui.activeTab === 'providers') renderProvidersTab(frag);
      else if (ui.activeTab === 'settings') renderSettingsTab(frag);
      else renderPageTab(frag);
      body.appendChild(frag);
      body.scrollTop = prevScroll;

      Object.keys(ui.tabEls).forEach(function (k) {
        ui.tabEls[k].classList.toggle('vl-active', k === ui.activeTab);
      });
      const act = getActiveProvider();
      const preset = act ? getPreset(act.preset) : null;
      const targetLabel = APP_CONFIG.targetLang ? getLanguageLabel(APP_CONFIG.targetLang) : '未选择目标语言';
      ui.panelSubtitle.textContent = (act ? act.name || (preset ? preset.name : '') : '未选择引擎') + ' → ' + targetLabel + ' · ' + (APP_CONFIG.pageMode === 'bilingual' ? '双语对照' : '替换原文');
    }

    /* ------------------------------ 初始化 ------------------------------ */

    function buildDom() {
      const host = document.createElement('div');
      host.id = 'vialingo-root';
      host.style.cssText = 'all: initial;';
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.appendChild(h('style', null, SHADOW_CSS));

      const app = h('div', { class: 'vl-app', 'data-theme': 'light' });

      const ball = h('button', { class: 'vl-ball', type: 'button', 'aria-label': 'ViaLingo 翻译（点按打开面板）', title: 'ViaLingo 译语 · 点按打开面板，拖动可换边' },
        h('span', { class: 'vl-ball-txt' }, '译'));
      const bubble = h('button', { class: 'vl-bubble', type: 'button', 'aria-label': '翻译选中文字' }, '译');
      const mask = h('div', { class: 'vl-mask' });

      // 面板
      const panel = h('div', { class: 'vl-panel', role: 'dialog', 'aria-label': 'ViaLingo 设置面板' });
      const panelSubtitle = h('div', { class: 'vl-subtitle' }, '');
      const closeBtn = h('button', { class: 'vl-icon-btn', type: 'button', 'aria-label': '关闭面板' }, '×');
      closeBtn.addEventListener('click', closePanel);
      const head = h('div', { class: 'vl-panel-head' },
        h('div', { class: 'vl-logo' }, '译'),
        h('div', { class: 'vl-head-text' },
          h('div', { class: 'vl-title' }, 'ViaLingo 译语', h('small', null, 'v' + SCRIPT_VERSION)),
          panelSubtitle),
        closeBtn);
      const tabs = h('div', { class: 'vl-tabs' });
      const tabEls = {};
      [['page', '网页'], ['providers', '引擎'], ['settings', '设置']].forEach(function (pair) {
        const btn = h('button', { class: 'vl-tab', type: 'button' }, pair[1]);
        btn.addEventListener('click', function () {
          if (ui.activeTab === pair[0] && !ui.editingProvider && !ui.presetPickerOpen) return;
          ui.activeTab = pair[0];
          ui.editingProvider = null;
          ui.presetPickerOpen = false;
          ui.formError = '';
          ui.formTest = { status: 'idle', message: '' };
          renderPanel(true);
        });
        tabEls[pair[0]] = btn;
        tabs.appendChild(btn);
      });
      const panelBody = h('div', { class: 'vl-body' });
      panel.append(head, tabs, panelBody);

      // 划词结果抽屉
      const sheet = h('div', { class: 'vl-sheet', role: 'dialog', 'aria-label': '划词翻译结果' });
      const sheetTitle = h('div', { class: 'vl-sheet-title' });
      const sheetClose = h('button', { class: 'vl-icon-btn', type: 'button', 'aria-label': '关闭翻译结果' }, '×');
      sheetClose.addEventListener('click', closeSheet);
      const sheetHead = h('div', { class: 'vl-sheet-head' }, sheetTitle, sheetClose);
      const sheetBody = h('div', { class: 'vl-sheet-body' });
      const sheetActions = h('div', { class: 'vl-sheet-actions' });
      sheet.append(sheetHead, sheetBody, sheetActions);

      const toast = h('div', { class: 'vl-toast' });

      app.append(mask, ball, bubble, panel, sheet, toast);
      shadow.appendChild(app);

      ui.host = host; ui.shadow = shadow; ui.app = app;
      ui.ball = ball; ui.bubble = bubble; ui.mask = mask;
      ui.panel = panel; ui.panelBody = panelBody; ui.panelSubtitle = panelSubtitle;
      ui.sheet = sheet; ui.sheetTitle = sheetTitle; ui.sheetBody = sheetBody; ui.sheetActions = sheetActions;
      ui.toast = toast; ui.tabEls = tabEls;

      // 阻止 UI 内的交互事件冒泡到宿主页面
      ['pointerdown', 'mousedown', 'touchstart', 'touchmove', 'touchend', 'click', 'contextmenu'].forEach(function (evt) {
        app.addEventListener(evt, function (e) { e.stopPropagation(); });
      });

      mask.addEventListener('click', function () {
        // 防止点击悬浮球打开面板时产生的同一次点击/幽灵点击立刻落在遮罩上把面板关掉
        if (Date.now() - ui.panelOpenedAt < 450) return;
        if (Date.now() - ui.lastBallHandledAt < 450) return;
        if (ui.sheetState.open) closeSheet();
        else if (ui.panelOpen) closePanel();
      });

      // 悬浮球：拖动换边 + 点按打开面板
      // 设计原则（真机兼容性）：
      //  1) “点按打开面板”优先由原生 click 触发（最可靠，且此时面板/遮罩尚未出现，不存在幽灵点击关闭面板）
      //  2) touchstart/touchend 与 pointer* 只负责拖动换边；点按结束后启动一个 280ms 兜底计时器，
      //     若 click 没有到来（极老 WebView 或页面拦截），由兜底计时器打开面板
      //  3) 拖动结束时抑制随后的 click，避免拖动后误开面板
      //  4) 所有入口都检查 lastBallHandledAt，确保一次点按只切换一次
      const HAS_TOUCH_EVENTS = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
      let suppressClickUntil = 0;
      let tapFallbackTimer = null;

      function clearTapFallback() {
        if (tapFallbackTimer) { clearTimeout(tapFallbackTimer); tapFallbackTimer = null; }
      }

      function doBallTap(source) {
        clearTapFallback();
        ui.lastBallHandledAt = Date.now();
        logWarn('悬浮球点按（' + source + '）');
        try {
          togglePanelFromBall();
        } catch (e) {
          logError('打开面板失败：', e);
        }
        return false;
      }

      function scheduleTapFallback() {
        clearTapFallback();
        tapFallbackTimer = setTimeout(function () {
          tapFallbackTimer = null;
          if (Date.now() - ui.lastBallHandledAt < 600) return; // click 已处理
          if (ui.drag) return; // 仍在拖动/按住
          if (Date.now() < suppressClickUntil) return;
          doBallTap('touch-fallback');
        }, 280);
      }

      function startBallGesture(source, clientX, clientY, pointerId) {
        clearTapFallback();
        suppressClickUntil = 0;
        ui.lastBallHandledAt = 0; // 新的手势开始，重置上一次点按的去重时间戳
        const rect = ball.getBoundingClientRect();
        const d = {
          source: source, pointerId: pointerId,
          startX: clientX, startY: clientY,
          startLeft: rect.left, startTop: rect.top,
          moved: false, longPressFired: false, longPressTimer: null
        };
        ui.drag = d;
        // 备用入口：按住悬浮球约 650ms 也会打开面板（万一某些环境 click 与兜底都失效）
        d.longPressTimer = setTimeout(function () {
          if (ui.drag !== d || d.moved || d.longPressFired) return;
          d.longPressFired = true;
          suppressClickUntil = Date.now() + 800;
          doBallTap('longpress');
        }, 650);
      }

      function clearLongPress(d) {
        if (d && d.longPressTimer) { clearTimeout(d.longPressTimer); d.longPressTimer = null; }
      }

      function moveBallGesture(clientX, clientY) {
        const d = ui.drag;
        if (!d) return;
        const dx = clientX - d.startX, dy = clientY - d.startY;
        if (!d.moved && Math.sqrt(dx * dx + dy * dy) > BALL_TAP_SLOP) {
          d.moved = true;
          clearLongPress(d);
          clearTapFallback();
          ball.classList.add('vl-dragging');
          ball.dataset.side = 'none';
        }
        if (d.moved) {
          const vp = viewportSize();
          const left = clamp(d.startLeft + dx, -BALL_PEEK, Math.max(-BALL_PEEK, vp.w - BALL_SIZE + BALL_PEEK));
          const top = clamp(d.startTop + dy, 6, Math.max(6, vp.h - BALL_SIZE - 6));
          ball.style.left = left + 'px';
          ball.style.top = top + 'px';
        }
      }

      function cancelBallGesture() {
        clearTapFallback();
        if (!ui.drag) return;
        const d = ui.drag;
        clearLongPress(d);
        ui.drag = null;
        ball.classList.remove('vl-dragging');
        try { if (d.pointerId !== null && d.pointerId !== undefined) ball.releasePointerCapture(d.pointerId); } catch (err) {}
        if (d.moved) positionBall(); // 拖动途中被取消：回到停靠位置
      }

      function endBallGesture() {
        const d = ui.drag;
        if (!d) return;
        clearLongPress(d);
        ui.drag = null;
        ball.classList.remove('vl-dragging');
        try { if (d.pointerId !== null && d.pointerId !== undefined) ball.releasePointerCapture(d.pointerId); } catch (err) {}
        if (d.moved) {
          suppressClickUntil = Date.now() + 600;
          clearTapFallback();
          const vp = viewportSize();
          const left = parseFloat(ball.style.left) || 0;
          const top = parseFloat(ball.style.top) || 0;
          const side = (left + BALL_SIZE / 2) < vp.w / 2 ? 'left' : 'right';
          const y = clamp(top / Math.max(1, vp.h - BALL_SIZE), 0, 1);
          APP_CONFIG.ballPos = { side: side, y: Math.round(y * 1000) / 1000 };
          saveConfig();
          positionBall();
        } else {
          // 不直接在 touchend/pointerup 里开面板：等原生 click 先试，280ms 内没来就兜底触发
          scheduleTapFallback();
        }
      }

      /* ---- 触摸事件（安卓 Via / WebView 主路径）：只负责拖动，点按交给 click / 兜底计时器 ---- */
      ball.addEventListener('touchstart', function (e) {
        if (!e.touches || e.touches.length !== 1) return;
        if (ui.drag) return;
        const t = e.touches[0];
        startBallGesture('touch', t.clientX, t.clientY, null);
      }, { passive: true });
      ball.addEventListener('touchmove', function (e) {
        const d = ui.drag;
        if (!d || d.source !== 'touch') return;
        const t = e.touches && e.touches[0];
        if (!t) return;
        if (e.cancelable) e.preventDefault(); // 阻止页面跟着滚动
        moveBallGesture(t.clientX, t.clientY);
      }, { passive: false });
      ball.addEventListener('touchend', function (e) {
        const d = ui.drag;
        if (!d || d.source !== 'touch') return;
        const t = e.changedTouches && e.changedTouches[0];
        if (t) moveBallGesture(t.clientX, t.clientY);
        if (d.moved && e.cancelable) e.preventDefault(); // 拖动结束不产生 click；普通点按不阻止，让原生 click 触发
        endBallGesture();
      }, { passive: false });
      ball.addEventListener('touchcancel', function () {
        if (ui.drag && ui.drag.source === 'touch') cancelBallGesture();
      });

      /* ---- Pointer 事件（鼠标 / 无 TouchEvent 的触屏环境） ---- */
      ball.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'touch' && HAS_TOUCH_EVENTS) return; // 触屏交给 touch* 处理，避免双触发
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (ui.drag) return;
        // 不 preventDefault，保证原生 click 正常产生
        startBallGesture('pointer', e.clientX, e.clientY, e.pointerId);
        try { ball.setPointerCapture(e.pointerId); } catch (err) {}
      });
      ball.addEventListener('pointermove', function (e) {
        const d = ui.drag;
        if (!d || d.source !== 'pointer') return;
        moveBallGesture(e.clientX, e.clientY);
      });
      ball.addEventListener('pointerup', function (e) {
        const d = ui.drag;
        if (!d || d.source !== 'pointer') return;
        moveBallGesture(e.clientX, e.clientY);
        endBallGesture();
      });
      ball.addEventListener('pointercancel', function () {
        if (ui.drag && ui.drag.source === 'pointer') cancelBallGesture();
      });

      /* ---- 原生 click（主入口 + 兜底去重） ---- */
      ball.addEventListener('click', function (e) {
        clearTapFallback();
        if (Date.now() < suppressClickUntil) { e.preventDefault(); return; }
        if (Date.now() - ui.lastBallHandledAt < 700) return; // 兜底计时器已处理
        doBallTap('click');
      });

      // 划词气泡
      function onBubbleTap(e) {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        const data = ui.bubbleData;
        if (!data || !data.text) return;
        ui.lastBubbleTap = Date.now();
        hideSelectionBubble();
        translateSelection(data.text);
      }
      bubble.addEventListener('pointerdown', onBubbleTap);
      bubble.addEventListener('click', function (e) {
        if (Date.now() - ui.lastBubbleTap < 800) return;
        onBubbleTap(e);
      });

      // ESC 关闭
      window.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' || e.keyCode === 27) {
          if (ui.sheetState.open) closeSheet();
          else if (ui.panelOpen) closePanel();
        }
      });

      window.addEventListener('resize', function () { positionBall(); });

      if (window.matchMedia) {
        try {
          ui.themeMedia = window.matchMedia('(prefers-color-scheme: dark)');
          if (ui.themeMedia.addEventListener) ui.themeMedia.addEventListener('change', applyTheme);
          else if (ui.themeMedia.addListener) ui.themeMedia.addListener(applyTheme);
        } catch (e) { ui.themeMedia = null; }
      }

      (document.documentElement || document.body).appendChild(host);
    }

    function init() {
      buildDom();
      applyTheme();
      positionBall();
      renderSheet();
      PageTranslator.subscribe(function (st) {
        if (ui.panelOpen && ui.activeTab === 'page') renderPanel();
      });
    }

    const api = {
      init: init,
      showSelectionBubble: showSelectionBubble,
      hideSelectionBubble: hideSelectionBubble,
      openPanel: openPanel,
      closePanel: closePanel,
      showToast: showToast,
      translateSelection: translateSelection,
      getState: function () {
        return { panelOpen: ui.panelOpen, activeTab: ui.activeTab, sheet: deepClone(ui.sheetState), editing: !!(ui.editingProvider), presetPickerOpen: ui.presetPickerOpen, overseasOpen: ui.overseasOpen, testingAll: ui.testingAll };
      }
    };
    return api;
  })();

  window.VL_UI = VLUI; // 供 SelectionWatcher 调用