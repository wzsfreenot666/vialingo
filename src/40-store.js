/* ============================================================================
   * 40 - 配置与存储
   *   Via 无 GM_setValue：默认用 localStorage（同源）保存本域名的设置；
   *   跨域全局默认配置由脚本顶部 SOURCE_CONFIG 提供；
   *   支持导出 / 导入 JSON 配置，方便迁移。
   * ========================================================================== */

  const CONFIG_KEY = 'vialingo.config.v1';
  let APP_CONFIG = null;

  function createDefaultProviders() {
    return [
      { id: 'builtin-mymemory', preset: 'mymemory', name: 'MyMemory（免费接口）', email: '' },
      { id: 'builtin-googlefree', preset: 'googlefree', name: 'Google 翻译（免费接口）' }
    ];
  }

  function createDefaultConfig() {
    return {
      version: 1,
      activeProviderId: 'builtin-mymemory',
      targetLang: 'zh-CN',
      pageMode: 'bilingual', // bilingual | replace
      selectionEnabled: true,
      ballEnabled: true,
      ballPos: null, // { side: 'left'|'right', y: 0~1 } 停靠边与纵向比例（贴边只露出约 2/3 圆）
      theme: 'auto', // auto | light | dark
      http: {
        proxy: '',
        timeout: 90000
      },
      advanced: {
        batchChars: 1500,
        batchItems: 40,
        cacheEnabled: true
      },
      providers: createDefaultProviders()
    };
  }

  const StorageLayer = (function () {
    let mode = 'memory';
    let memValue = null;
    try {
      const k = CONFIG_KEY + '.probe';
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      mode = 'localStorage';
    } catch (e) {
      mode = 'memory';
    }
    return {
      getMode: function () { return mode; },
      read: function () {
        if (mode === 'localStorage') {
          try {
            const raw = window.localStorage.getItem(CONFIG_KEY);
            return raw ? JSON.parse(raw) : null;
          } catch (e) { return null; }
        }
        return memValue ? deepClone(memValue) : null;
      },
      write: function (obj) {
        if (mode === 'localStorage') {
          try {
            window.localStorage.setItem(CONFIG_KEY, JSON.stringify(obj));
            return true;
          } catch (e) {
            memValue = deepClone(obj);
            return false;
          }
        }
        memValue = deepClone(obj);
        return false;
      },
      clear: function () {
        if (mode === 'localStorage') {
          try { window.localStorage.removeItem(CONFIG_KEY); } catch (e) {}
        }
        memValue = null;
      }
    };
  })();

  function sanitizeProviders(list) {
    if (!Array.isArray(list)) return [];
    const seen = {};
    const out = [];
    list.forEach(function (p) {
      if (!isPlainObject(p)) return;
      const preset = getPreset(p.preset);
      if (!preset) { logWarn('忽略未知预设的引擎：' + p.preset); return; }
      const item = deepClone(p);
      if (!item.id || typeof item.id !== 'string') item.id = uid('p');
      if (seen[item.id]) item.id = uid('p');
      seen[item.id] = true;
      if (!item.name || typeof item.name !== 'string') item.name = preset.name;
      out.push(item);
    });
    return out;
  }

  function normalizeConfig(input) {
    const cfg = deepMerge(createDefaultConfig(), isPlainObject(input) ? input : {});
    // 空字符串表示用户在“翻译为目标语言”里主动取消选择；非法值才回退到简体中文
    if (typeof cfg.targetLang !== 'string') cfg.targetLang = 'zh-CN';
    else if (cfg.targetLang !== '' && !LANG_MAP_BY_CODE[cfg.targetLang]) cfg.targetLang = 'zh-CN';
    if (cfg.pageMode !== 'replace') cfg.pageMode = 'bilingual';
    if (['auto', 'light', 'dark'].indexOf(cfg.theme) < 0) cfg.theme = 'auto';
    cfg.selectionEnabled = !!cfg.selectionEnabled;
    cfg.ballEnabled = !!cfg.ballEnabled;
    if (!isPlainObject(cfg.http)) cfg.http = { proxy: '', timeout: 90000 };
    if (typeof cfg.http.proxy !== 'string') cfg.http.proxy = '';
    cfg.http.timeout = clamp(Number(cfg.http.timeout) || 90000, 5000, 300000);
    if (!isPlainObject(cfg.advanced)) cfg.advanced = { batchChars: 1500, batchItems: 40, cacheEnabled: true };
    cfg.advanced.batchChars = clamp(Number(cfg.advanced.batchChars) || 1500, 200, 6000);
    cfg.advanced.batchItems = clamp(Number(cfg.advanced.batchItems) || 40, 1, 100);
    cfg.advanced.cacheEnabled = cfg.advanced.cacheEnabled !== false;
    cfg.providers = sanitizeProviders(cfg.providers);
    if (!cfg.providers.length) cfg.providers = createDefaultProviders();
    let found = null;
    for (let i = 0; i < cfg.providers.length; i++) if (cfg.providers[i].id === cfg.activeProviderId) found = cfg.providers[i];
    if (!found) {
      cfg.activeProviderId = cfg.providers[0].id;
    }
    // 校验/迁移悬浮球位置：新格式 { side, y }；兼容旧版 { left, top }
    if (isPlainObject(cfg.ballPos)) {
      const bp = cfg.ballPos;
      if ((bp.side === 'left' || bp.side === 'right') && typeof bp.y === 'number' && isFinite(bp.y)) {
        cfg.ballPos = { side: bp.side, y: clamp(bp.y, 0, 1) };
      } else if (typeof bp.left === 'number' && typeof bp.top === 'number' && isFinite(bp.left) && isFinite(bp.top)) {
        const vw = (typeof window !== 'undefined' && window.innerWidth) || 800;
        const vh = (typeof window !== 'undefined' && window.innerHeight) || 800;
        cfg.ballPos = { side: (bp.left + 21) < vw / 2 ? 'left' : 'right', y: clamp(bp.top / Math.max(1, vh - 42), 0, 1) };
      } else {
        cfg.ballPos = null;
      }
    } else {
      cfg.ballPos = null;
    }
    return cfg;
  }

  function loadConfig() {
    let cfg = createDefaultConfig();
    if (isPlainObject(SOURCE_CONFIG)) {
      const src = deepClone(SOURCE_CONFIG);
      // 只接受用户明确写出的键，避免空字符串 / 空数组覆盖默认
      Object.keys(src).forEach(function (k) {
        const v = src[k];
        if (v === undefined || v === null || v === '') return;
        if (k === 'providers') {
          if (Array.isArray(v) && v.length) cfg.providers = v;
          return;
        }
        if (isPlainObject(v) && isPlainObject(cfg[k])) cfg[k] = deepMerge(cfg[k], v);
        else cfg[k] = v;
      });
    }
    const saved = StorageLayer.read();
    if (saved && isPlainObject(saved)) cfg = deepMerge(cfg, saved);
    cfg = normalizeConfig(cfg);
    APP_CONFIG = cfg;
    return cfg;
  }

  function saveConfig(cfg) {
    APP_CONFIG = normalizeConfig(cfg || APP_CONFIG);
    return StorageLayer.write(APP_CONFIG);
  }

  /** 清掉本域名保存的面板配置，回到「源码配置区 + 默认值」 */
  function resetLocalConfig() {
    StorageLayer.clear();
    return loadConfig();
  }

  function getActiveProvider(cfg) {
    cfg = cfg || APP_CONFIG;
    if (!cfg) return null;
    for (let i = 0; i < cfg.providers.length; i++) {
      if (cfg.providers[i].id === cfg.activeProviderId) return cfg.providers[i];
    }
    return cfg.providers[0] || null;
  }

  function getProviderById(id) {
    if (!APP_CONFIG) return null;
    for (let i = 0; i < APP_CONFIG.providers.length; i++) if (APP_CONFIG.providers[i].id === id) return APP_CONFIG.providers[i];
    return null;
  }

  /** 检查某引擎是否已填好必填项，返回 { ok, missing: [] } */
  function checkProviderConfig(provider) {
    const preset = getPresetOf(provider);
    if (!preset) return { ok: false, missing: ['未知预设'] };
    const missing = [];
    (preset.fields || []).forEach(function (f) {
      if (f.required && !getFieldValue(provider, f.key)) missing.push(f.label);
    });
    return { ok: missing.length === 0, missing: missing };
  }

  /** 导出可读 JSON（会包含 API Key，提醒用户勿公开） */
  function exportConfigText() {
    const cfg = deepClone(APP_CONFIG);
    if (cfg && cfg.ballPos) delete cfg.ballPos;
    return JSON.stringify(cfg, null, 2);
  }

  /** 导入 JSON 配置；返回 { ok, error? } */
  function importConfigText(text) {
    let parsed;
    try { parsed = JSON.parse(String(text || '').trim()); } catch (e) { return { ok: false, error: '不是合法的 JSON：' + e.message }; }
    if (!isPlainObject(parsed)) return { ok: false, error: '配置必须是一个 JSON 对象' };
    const next = normalizeConfig(deepMerge(createDefaultConfig(), parsed));
    APP_CONFIG = next;
    StorageLayer.write(next);
    return { ok: true };
  }