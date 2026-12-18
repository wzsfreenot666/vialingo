/* ============================================================================
   * 45 - 翻译编排：调用适配器、单条重试、内存缓存、连接测试、分批
   * ========================================================================== */

  const translationCache = new Map();
  const CACHE_LIMIT = 1200;

  function clearTranslationCache() {
    translationCache.clear();
  }

  function getCacheSize() {
    return translationCache.size;
  }

  function makeCacheKey(provider, sourceLang, targetLang, text) {
    return (provider ? provider.id + '|' + provider.preset : 'none') + '|' + sourceLang + '>' + targetLang + '|' + text;
  }

  function cacheGet(key) {
    if (!APP_CONFIG || !APP_CONFIG.advanced.cacheEnabled) return undefined;
    if (!translationCache.has(key)) return undefined;
    const v = translationCache.get(key);
    // LRU：命中后移到末尾
    translationCache.delete(key);
    translationCache.set(key, v);
    return v;
  }

  function cacheSet(key, value) {
    if (!APP_CONFIG || !APP_CONFIG.advanced.cacheEnabled) return;
    if (translationCache.has(key)) translationCache.delete(key);
    translationCache.set(key, value);
    while (translationCache.size > CACHE_LIMIT) {
      const first = translationCache.keys().next().value;
      translationCache.delete(first);
    }
  }

  function makeSignal(controller) {
    if (!controller) return null;
    return controller.signal || controller;
  }

  /**
   * 用指定引擎翻译一组文本（自动对缺失项做单条重试，仍失败则回退原文）
   */
  async function translateTextsWithProvider(provider, texts, opts) {
    opts = opts || {};
    const preset = ensureProviderConfigured(provider);
    const adapter = getAdapterForProvider(provider);
    const sourceLang = opts.sourceLang || 'auto';
    const targetLang = opts.targetLang || (APP_CONFIG && APP_CONFIG.targetLang) || 'zh-CN';
    const timeout = opts.timeout || (APP_CONFIG && APP_CONFIG.http && APP_CONFIG.http.timeout) || 90000;
    const signal = makeSignal(opts.signal);
    const ctx = {
      sourceLang: sourceLang,
      targetLang: targetLang,
      timeout: clamp(timeout, 3000, 300000),
      signal: signal,
      providerName: provider.name || preset.name
    };
    let result = await adapter.translate(provider, texts, ctx);
    if (!Array.isArray(result)) result = [];

    for (let i = 0; i < texts.length; i++) {
      if (result[i] === null || result[i] === undefined || String(result[i]).trim() === '') {
        if (texts.length > 1) {
          try {
            const one = await adapter.translate(provider, [texts[i]], ctx);
            if (one && one[0] !== null && one[0] !== undefined && String(one[0]).trim() !== '') {
              result[i] = String(one[0]);
              continue;
            }
          } catch (e) {
            logWarn('单条重试失败：', e && e.message);
          }
        }
        result[i] = texts[i]; // 回退原文
      } else {
        result[i] = String(result[i]);
      }
    }
    return result;
  }

  /** 翻译单个文本（带缓存），供划词翻译等场景使用 */
  async function translateSingle(text, opts) {
    opts = opts || {};
    const provider = opts.provider || getActiveProvider();
    if (!provider) throw makeError('尚未配置翻译引擎，请点开设置添加', 'CONFIG');
    const targetLang = opts.targetLang !== undefined
      ? opts.targetLang
      : (APP_CONFIG && typeof APP_CONFIG.targetLang === 'string' ? APP_CONFIG.targetLang : 'zh-CN');
    if (!targetLang) throw makeError('尚未选择翻译目标语言。请打开面板，在「网页」标签选择「翻译为目标语言」。', 'CONFIG');
    const sourceLang = opts.sourceLang || 'auto';
    const key = makeCacheKey(provider, sourceLang, targetLang, text);
    const cached = cacheGet(key);
    if (cached !== undefined) {
      return { text: cached, provider: provider, cached: true };
    }
    const arr = await translateTextsWithProvider(provider, [text], {
      sourceLang: sourceLang,
      targetLang: targetLang,
      timeout: opts.timeout,
      signal: opts.signal
    });
    const translated = arr[0] !== undefined ? arr[0] : text;
    cacheSet(key, translated);
    return { text: translated, provider: provider, cached: false };
  }

  /**
   * 选择一句与目标语言不同的测试文本。
   * 目标语言是英语时不能再用英文测试句，否则 MyMemory 等接口会报 “PLEASE SELECT TWO DISTINCT LANGUAGES”，
   * 也会让测速无法真正验证“外语 -> 目标语言”的链路。
   */
  function getConnectionTestText(targetLang) {
    const t = String(targetLang || '').trim().toLowerCase();
    if (t === 'en' || t.indexOf('en-') === 0 || t.indexOf('en_') === 0) {
      return '你好，世界！这是 ViaLingo 的连接测试。';
    }
    return 'Hello, world! This is a ViaLingo connection test.';
  }

  /**
   * 测试连接 / 测速：翻译一句固定文本，返回耗时与结果
   * opts.timeout 可指定本次测速的超时时间（默认 15 秒，避免免费接口卡住时界面长时间无反馈）
   */
  async function testProviderConnection(provider, targetLang, opts) {
    opts = opts || {};
    const started = Date.now();
    const timeout = Math.max(3000, Number(opts.timeout) || 15000);
    const effectiveTarget = targetLang || (APP_CONFIG && APP_CONFIG.targetLang) || 'zh-CN';
    const testText = getConnectionTestText(effectiveTarget);
    try {
      const arr = await translateTextsWithProvider(provider, [testText], {
        sourceLang: 'auto',
        targetLang: effectiveTarget,
        timeout: timeout,
        signal: opts.signal
      });
      const translated = arr && arr[0] !== undefined && arr[0] !== null ? String(arr[0]).trim() : '';
      if (!translated) throw makeError('接口返回了空结果', 'BAD_RESPONSE');
      if (translated === testText) {
        throw makeError('接口返回了原文（未翻译）：可能是源语言与目标语言相同，或服务未正常翻译', 'BAD_RESPONSE');
      }
      return { ok: true, text: translated, ms: Date.now() - started };
    } catch (e) {
      let msg = (e && e.message) || String(e);
      if (e && e.vlCode === 'NETWORK') {
        msg += '。若该接口不支持浏览器跨域（CORS），可换用支持跨域的接口，或在“设置 → 高级”填写 CORS 代理';
      }
      return { ok: false, error: msg, ms: Date.now() - started, code: e && e.vlCode };
    }
  }

  /**
   * 把文本数组按「字符数 / 条数」切成批次
   * @returns {Array<Array<string>>}
   */
  function chunkTextList(texts, maxChars, maxItems) {
    maxChars = maxChars || 1500;
    maxItems = maxItems || 40;
    const chunks = [];
    let cur = [];
    let chars = 0;
    for (let i = 0; i < texts.length; i++) {
      const t = texts[i];
      const cost = t.length + 8; // 编号标记的余量
      if (cur.length && (cur.length >= maxItems || chars + cost > maxChars)) {
        chunks.push(cur);
        cur = [];
        chars = 0;
      }
      cur.push(t);
      chars += cost;
    }
    if (cur.length) chunks.push(cur);
    return chunks;
  }

  /** 给用户看的友好错误信息 */
  function friendlyError(err) {
    let msg = (err && err.message) || String(err || '未知错误');
    if (err && err.vlCode === 'NETWORK') {
      msg += '\n可能是接口不支持浏览器跨域（CORS）或被网络拦截：可换用 DeepSeek / 通义千问 / 硅基流动 等支持跨域的接口，或在设置 → 高级里配置 CORS 代理。';
    } else if (err && err.vlCode === 'TIMEOUT') {
      msg += '\n可在设置 → 高级里调大超时时间，或换一个更快的模型。';
    }
    return msg;
  }