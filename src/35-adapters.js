/* ============================================================================
   * 35 - 服务商适配器（Adapters）
   * 统一接口：adapter.translate(provider, texts, ctx) -> Promise<Array<string|null>>
   *   provider: 用户保存的引擎配置对象（含 preset / apiKey / baseUrl / model ...）
   *   texts:    要翻译的文本数组（页面翻译时每一项都是单行文本）
   *   ctx:      { sourceLang, targetLang, timeout, signal, providerName }
   * 返回数组中某一位为 null 表示该条解析失败，由上层做单条重试 / 回退原文
   * ========================================================================== */

  function getPresetOf(provider) {
    return getPreset(provider && provider.preset);
  }

  function getFieldValue(provider, key) {
    if (provider && provider[key] !== undefined && provider[key] !== null && String(provider[key]).trim() !== '') {
      return String(provider[key]).trim();
    }
    const preset = getPresetOf(provider);
    if (preset && preset.defaults && preset.defaults[key] !== undefined) return String(preset.defaults[key]).trim();
    return '';
  }

  function ensureProviderConfigured(provider) {
    if (!provider) throw makeError('尚未选择翻译引擎，请先在设置里添加并选择引擎', 'CONFIG');
    const preset = getPresetOf(provider);
    if (!preset) throw makeError('未知的引擎预设：' + provider.preset, 'CONFIG');
    const fields = preset.fields || [];
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (!f.required) continue;
      if (!getFieldValue(provider, f.key)) {
        throw makeError('「' + (provider.name || preset.name) + '」缺少必填项：' + f.label, 'CONFIG');
      }
    }
    return preset;
  }

  /* ------------------------------ 大模型提示词 ------------------------------ */

  function buildSystemPrompt(targetLang) {
    return [
      'You are a professional translation engine.',
      'Translate all user-provided text into ' + getLanguageEnName(targetLang) + ' (' + targetLang + ').',
      'Rules:',
      '1. Output only the translation, with no explanations, notes, or surrounding quotes.',
      '2. Preserve the original meaning, tone, numbers, URLs, code and formatting.',
      '3. The input consists of segments marked with [0], [1], ... Keep every marker exactly at the start of its translated segment, keep the same order and count, one segment per line.',
      '4. If a segment is already in the target language, keep it unchanged.'
    ].join('\n');
  }

  function buildBatchUserPrompt(texts) {
    return texts.map(function (t, i) { return '[' + i + '] ' + flattenText(t); }).join('\n');
  }

  /** 解析带 [n] 编号的大模型输出；某条缺失返回 null */
  function parseNumberedResponse(content, count) {
    const out = new Array(count).fill(null);
    if (!content) return out;
    let text = String(content).replace(/\r\n?/g, '\n').trim();
    text = text.replace(/^```[a-zA-Z0-9_-]*\s*\n/, '').replace(/\n?```\s*$/, '').trim();
    if (!text) return out;

    if (count === 1) {
      text = text.replace(/^\s*[\*_]{0,2}\s*(?:\[\s*0\s*\]|【\s*0\s*】)\s*[\*_]{0,2}\s*[:：.-]?\s*/, '');
      // 模型有时会加“译文：”前缀
      text = text.replace(/^(?:译文|翻译|Translation|Translated text)\s*[:：]\s*/i, '');
      const val = text.trim();
      out[0] = val || null;
      return out;
    }

    // 优先匹配行首的编号标记（容忍 markdown 列表符 / 加粗）
    const matches = [];
    let re = /(^|\n)[ \t>*#-]*[\[【]\s*(\d+)\s*[\]】][ \t]*[\*_]*[ \t]*[:：.-]?[ \t]*/g;
    let m;
    while ((m = re.exec(text))) {
      matches.push({ idx: Number(m[2]), start: m.index, contentStart: re.lastIndex });
    }
    if (!matches.length) {
      re = /[\[【]\s*(\d+)\s*[\]】][ \t]*[:：.-]?[ \t]*/g;
      while ((m = re.exec(text))) {
        matches.push({ idx: Number(m[1]), start: m.index, contentStart: re.lastIndex });
      }
    }
    for (let i = 0; i < matches.length; i++) {
      const cur = matches[i];
      if (cur.idx < 0 || cur.idx >= count) continue;
      const end = (i + 1 < matches.length) ? matches[i + 1].start : text.length;
      let val = text.slice(cur.contentStart, end).trim().replace(/\n{2,}/g, '\n');
      if (val) out[cur.idx] = val;
    }
    return out;
  }

  /* ------------------------------ 通用辅助 ------------------------------ */

  function normalizeEndpoint(baseUrl, suffix) {
    let u = String(baseUrl || '').trim().replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(u)) return u;
    return u + suffix;
  }

  function pickMissing(retryTexts) {
    return retryTexts;
  }

  /** 把“按行拼接再拆分”的机器翻译结果映射回原数组；对不上就返回 null 让上层逐条重试 */
  function splitJoinedTranslation(joinedText, count) {
    if (typeof joinedText !== 'string') return new Array(count).fill(null);
    const parts = joinedText.replace(/\r\n?/g, '\n').split('\n');
    if (parts.length === count) return parts.map(function (s) { return s.trim(); });
    return new Array(count).fill(null);
  }

  /* ------------------------------ OpenAI 兼容 ------------------------------ */

  const openaiAdapter = {
    async translate(provider, texts, ctx) {
      const preset = ensureProviderConfigured(provider);
      const baseUrl = getFieldValue(provider, 'baseUrl') || (preset.defaults && preset.defaults.baseUrl) || '';
      const url = normalizeEndpoint(baseUrl, '/chat/completions');
      const model = getFieldValue(provider, 'model');
      if (!model) throw makeError('未填写模型名称', 'CONFIG');
      const headers = { 'Content-Type': 'application/json' };
      const apiKey = getFieldValue(provider, 'apiKey');
      if (apiKey) headers['Authorization'] = 'Bearer ' + apiKey;
      if (/openrouter\.ai/i.test(url)) {
        headers['HTTP-Referer'] = 'https://github.com/wzsfreenot666/vialingo';
        headers['X-Title'] = 'ViaLingo';
      }
      const body = {
        model: model,
        stream: false,
        messages: [
          { role: 'system', content: buildSystemPrompt(ctx.targetLang) },
          { role: 'user', content: buildBatchUserPrompt(texts) }
        ]
      };
      const data = await httpJson({ method: 'POST', url: url, headers: headers, body: JSON.stringify(body), timeout: ctx.timeout, signal: ctx.signal });
      if (data && data.error) throw makeError(extractApiError(data, '', 200), 'API');
      const choice = data && data.choices && data.choices[0];
      let content = choice && choice.message ? choice.message.content : '';
      if (Array.isArray(content)) content = content.map(function (c) { return typeof c === 'string' ? c : (c && c.text) || ''; }).join('');
      content = stripThinking(content || '');
      if (!content) throw makeError('模型返回了空内容', 'EMPTY');
      return parseNumberedResponse(content, texts.length);
    }
  };

  /* ------------------------------ Anthropic Claude ------------------------------ */

  const anthropicAdapter = {
    async translate(provider, texts, ctx) {
      ensureProviderConfigured(provider);
      const model = getFieldValue(provider, 'model') || 'claude-3-5-haiku-latest';
      const headers = {
        'Content-Type': 'application/json',
        'x-api-key': getFieldValue(provider, 'apiKey'),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      };
      const body = {
        model: model,
        max_tokens: 4096,
        system: buildSystemPrompt(ctx.targetLang),
        messages: [{ role: 'user', content: buildBatchUserPrompt(texts) }]
      };
      const data = await httpJson({ method: 'POST', url: 'https://api.anthropic.com/v1/messages', headers: headers, body: JSON.stringify(body), timeout: ctx.timeout, signal: ctx.signal });
      let content = '';
      if (data && Array.isArray(data.content)) {
        content = data.content.filter(function (b) { return b && b.type === 'text'; }).map(function (b) { return b.text || ''; }).join('\n');
      }
      content = stripThinking(content);
      if (!content) throw makeError('Claude 返回了空内容', 'EMPTY');
      return parseNumberedResponse(content, texts.length);
    }
  };

  /* ------------------------------ Google Gemini ------------------------------ */

  const geminiAdapter = {
    async translate(provider, texts, ctx) {
      ensureProviderConfigured(provider);
      const model = getFieldValue(provider, 'model') || 'gemini-2.0-flash';
      const key = getFieldValue(provider, 'apiKey');
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key);
      const body = {
        systemInstruction: { parts: [{ text: buildSystemPrompt(ctx.targetLang) }] },
        contents: [{ role: 'user', parts: [{ text: buildBatchUserPrompt(texts) }] }],
        generationConfig: { temperature: 0.2 }
      };
      const data = await httpJson({ method: 'POST', url: url, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), timeout: ctx.timeout, signal: ctx.signal });
      if (data && data.error) throw makeError(extractApiError(data, '', 200), 'API');
      const cand = data && data.candidates && data.candidates[0];
      let content = '';
      if (cand && cand.content && Array.isArray(cand.content.parts)) {
        content = cand.content.parts.map(function (p) { return (p && p.text) || ''; }).join('');
      }
      content = stripThinking(content);
      if (!content) {
        const block = data && data.promptFeedback && data.promptFeedback.blockReason;
        throw makeError(block ? 'Gemini 拒绝处理（' + block + '）' : 'Gemini 返回了空内容', 'EMPTY');
      }
      return parseNumberedResponse(content, texts.length);
    }
  };

  /* ------------------------------ DeepL ------------------------------ */

  const DEEPL_TARGET = { 'zh-CN': 'ZH-HANS', 'zh-TW': 'ZH-HANT', 'en': 'EN-US', 'ja': 'JA', 'ko': 'KO', 'fr': 'FR', 'de': 'DE', 'es': 'ES', 'ru': 'RU', 'pt': 'PT-PT', 'it': 'IT', 'ar': 'AR', 'tr': 'TR', 'nl': 'NL', 'pl': 'PL', 'uk': 'UK' };
  const DEEPL_SOURCE = { 'zh-CN': 'ZH', 'zh-TW': 'ZH', 'en': 'EN', 'ja': 'JA', 'ko': 'KO', 'fr': 'FR', 'de': 'DE', 'es': 'ES', 'ru': 'RU', 'pt': 'PT', 'it': 'IT', 'ar': 'AR', 'tr': 'TR', 'nl': 'NL', 'pl': 'PL', 'uk': 'UK' };

  const deeplAdapter = {
    async translate(provider, texts, ctx) {
      ensureProviderConfigured(provider);
      const key = getFieldValue(provider, 'apiKey');
      const host = /:fx$/i.test(key) ? 'https://api-free.deepl.com' : 'https://api.deepl.com';
      const body = {
        text: texts,
        target_lang: DEEPL_TARGET[ctx.targetLang] || String(ctx.targetLang).toUpperCase()
      };
      if (ctx.sourceLang && ctx.sourceLang !== 'auto' && DEEPL_SOURCE[ctx.sourceLang]) body.source_lang = DEEPL_SOURCE[ctx.sourceLang];
      const data = await httpJson({
        method: 'POST', url: host + '/v2/translate',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'DeepL-Auth-Key ' + key },
        body: JSON.stringify(body), timeout: ctx.timeout, signal: ctx.signal
      });
      if (data && Array.isArray(data.translations)) {
        const arr = data.translations.map(function (t) { return (t && t.text) || null; });
        if (arr.length === texts.length) return arr;
      }
      throw makeError('DeepL 返回格式异常', 'BAD_RESPONSE');
    }
  };

  /* ------------------------------ Microsoft Translator ------------------------------ */

  const MS_LANG = { 'zh-CN': 'zh-Hans', 'zh-TW': 'zh-Hant', 'en': 'en', 'ja': 'ja', 'ko': 'ko', 'fr': 'fr', 'de': 'de', 'es': 'es', 'ru': 'ru', 'pt': 'pt', 'it': 'it', 'ar': 'ar', 'th': 'th', 'vi': 'vi', 'id': 'id', 'tr': 'tr', 'nl': 'nl', 'pl': 'pl', 'uk': 'uk', 'hi': 'hi' };

  const microsoftAdapter = {
    async translate(provider, texts, ctx) {
      ensureProviderConfigured(provider);
      const key = getFieldValue(provider, 'apiKey');
      const region = getFieldValue(provider, 'region');
      const to = MS_LANG[ctx.targetLang] || ctx.targetLang;
      let url = 'https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&to=' + encodeURIComponent(to);
      if (ctx.sourceLang && ctx.sourceLang !== 'auto' && MS_LANG[ctx.sourceLang]) url += '&from=' + encodeURIComponent(MS_LANG[ctx.sourceLang]);
      const headers = { 'Content-Type': 'application/json', 'Ocp-Apim-Subscription-Key': key };
      if (region) headers['Ocp-Apim-Subscription-Region'] = region;
      const data = await httpJson({
        method: 'POST', url: url, headers: headers,
        body: JSON.stringify(texts.map(function (t) { return { Text: t }; })),
        timeout: ctx.timeout, signal: ctx.signal
      });
      if (Array.isArray(data) && data.length === texts.length) {
        return data.map(function (item) {
          const t = item && item.translations && item.translations[0];
          return t && t.text != null ? String(t.text) : null;
        });
      }
      throw makeError('微软翻译返回格式异常', 'BAD_RESPONSE');
    }
  };

  /* ------------------------------ 百度翻译（MD5 签名） ------------------------------ */

  const BAIDU_LANG = { 'zh-CN': 'zh', 'zh-TW': 'cht', 'en': 'en', 'ja': 'jp', 'ko': 'kor', 'fr': 'fra', 'de': 'de', 'es': 'spa', 'ru': 'ru', 'pt': 'pt', 'it': 'it', 'ar': 'ara', 'th': 'th', 'vi': 'vie', 'id': 'id', 'tr': 'tr', 'nl': 'nl', 'pl': 'pl', 'uk': 'uk', 'hi': 'hi' };

  const baiduAdapter = {
    async translate(provider, texts, ctx) {
      ensureProviderConfigured(provider);
      const appId = getFieldValue(provider, 'appId');
      const secret = getFieldValue(provider, 'apiKey');
      const q = texts.join('\n');
      const salt = String(Date.now());
      const sign = md5(appId + q + salt + secret);
      const params = new URLSearchParams();
      params.set('q', q);
      params.set('from', ctx.sourceLang && ctx.sourceLang !== 'auto' ? (BAIDU_LANG[ctx.sourceLang] || ctx.sourceLang) : 'auto');
      params.set('to', BAIDU_LANG[ctx.targetLang] || ctx.targetLang);
      params.set('appid', appId);
      params.set('salt', salt);
      params.set('sign', sign);
      const data = await httpJson({
        method: 'POST', url: 'https://fanyi-api.baidu.com/api/trans/vip/translate',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(), timeout: ctx.timeout, signal: ctx.signal
      });
      if (data && data.error_code && !data.trans_result) {
        throw makeError('百度翻译错误 ' + data.error_code + '：' + (data.error_msg || '未知错误'), 'API');
      }
      if (!data || !Array.isArray(data.trans_result)) throw makeError('百度翻译返回格式异常', 'BAD_RESPONSE');
      if (texts.length === 1) return [data.trans_result.map(function (r) { return r.dst; }).join('\n')];
      const lines = data.trans_result.map(function (r) { return r.dst; });
      if (lines.length === texts.length) return lines;
      return splitJoinedTranslation(lines.join('\n'), texts.length);
    }
  };

  /* ------------------------------ 有道智云（SHA-256 v3 签名） ------------------------------ */

  const YOUDAO_LANG = { 'zh-CN': 'zh-CHS', 'zh-TW': 'zh-CHT', 'en': 'en', 'ja': 'ja', 'ko': 'ko', 'fr': 'fr', 'de': 'de', 'es': 'es', 'ru': 'ru', 'pt': 'pt', 'it': 'it', 'ar': 'ar', 'th': 'th', 'vi': 'vi', 'id': 'id', 'tr': 'tr', 'nl': 'nl', 'pl': 'pl', 'uk': 'uk', 'hi': 'hi' };

  function youdaoTruncate(q) {
    const len = q.length;
    if (len <= 20) return q;
    return q.slice(0, 10) + len + q.slice(len - 10);
  }

  const youdaoAdapter = {
    async translate(provider, texts, ctx) {
      ensureProviderConfigured(provider);
      const appKey = getFieldValue(provider, 'appKey');
      const appSecret = getFieldValue(provider, 'appSecret');
      const q = texts.join('\n');
      const salt = String(Date.now());
      const curtime = String(Math.floor(Date.now() / 1000));
      const sign = sha256(appKey + youdaoTruncate(q) + salt + curtime + appSecret);
      const params = new URLSearchParams();
      params.set('q', q);
      params.set('from', ctx.sourceLang && ctx.sourceLang !== 'auto' ? (YOUDAO_LANG[ctx.sourceLang] || ctx.sourceLang) : 'auto');
      params.set('to', YOUDAO_LANG[ctx.targetLang] || ctx.targetLang);
      params.set('appKey', appKey);
      params.set('salt', salt);
      params.set('sign', sign);
      params.set('signType', 'v3');
      params.set('curtime', curtime);
      const data = await httpJson({
        method: 'POST', url: 'https://openapi.youdao.com/api',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(), timeout: ctx.timeout, signal: ctx.signal
      });
      if (!data || String(data.errorCode) !== '0') {
        const code = data ? data.errorCode : '?';
        throw makeError('有道翻译错误码 ' + code + '（请检查 appKey / appSecret 或额度）', 'API');
      }
      const tr = Array.isArray(data.translation) ? data.translation : [];
      if (texts.length === 1) return [tr.join('\n')];
      if (tr.length === texts.length) return tr;
      return splitJoinedTranslation(tr.join('\n'), texts.length);
    }
  };

  /* ------------------------------ Google 翻译（免费接口） ------------------------------ */

  async function googleFreeOnce(q, sourceLang, targetLang, ctx) {
    const sl = sourceLang && sourceLang !== 'auto' ? sourceLang : 'auto';
    const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=' + encodeURIComponent(sl) + '&tl=' + encodeURIComponent(targetLang) + '&q=' + encodeURIComponent(q);
    const res = await httpRequest({ method: 'GET', url: url, timeout: ctx.timeout, signal: ctx.signal });
    if (res.status < 200 || res.status >= 300) throw makeError('Google 翻译 HTTP ' + res.status, 'HTTP', { status: res.status });
    let data;
    try { data = JSON.parse(res.text); } catch (e) { throw makeError('Google 翻译返回格式异常', 'BAD_RESPONSE'); }
    if (!data || !Array.isArray(data[0])) throw makeError('Google 翻译返回格式异常', 'BAD_RESPONSE');
    return data[0].map(function (seg) { return seg && seg[0] ? seg[0] : ''; }).join('');
  }

  const googleFreeAdapter = {
    async translate(provider, texts, ctx) {
      if (texts.length === 1) {
        const r = await googleFreeOnce(texts[0], ctx.sourceLang, ctx.targetLang, ctx);
        return [r];
      }
      const joined = texts.join('\n');
      const full = await googleFreeOnce(joined, ctx.sourceLang, ctx.targetLang, ctx);
      const parts = splitJoinedTranslation(full, texts.length);
      if (parts.every(function (p) { return p != null; })) return parts;
      // 行数对不上：逐条翻译
      const out = [];
      for (let i = 0; i < texts.length; i++) {
        if (ctx.signal && ctx.signal.aborted) throw makeError('请求已取消', 'ABORTED');
        out.push(await googleFreeOnce(texts[i], ctx.sourceLang, ctx.targetLang, ctx));
      }
      return out;
    }
  };

  /* ------------------------------ MyMemory（免费） ------------------------------ */

  /**
   * MyMemory 语言对：
   * - 不传固定源语言时使用服务端自动检测 `autodetect|<目标语言>`，避免把法语/德语等拉丁语系文本误判成 en，
   *   也避免原文含一个汉字就被误判成 zh-CN 而触发 “PLEASE SELECT TWO DISTINCT LANGUAGES”
   * - 如果调用方明确指定了源语言且与目标语言相同，返回 null 表示无需翻译（直接保留原文）
   */
  function myMemoryLangPair(sourceLang, targetLang) {
    let src = String(sourceLang || '').trim();
    let tgt = String(targetLang || '').trim();
    const auto = !src || src.toLowerCase() === 'auto';
    src = auto ? 'autodetect' : src;
    if (!auto && src.toLowerCase() === tgt.toLowerCase()) return null;
    return src + '|' + tgt;
  }

  /** MyMemory 在源语言与目标语言相同时会返回 “PLEASE SELECT TWO DISTINCT LANGUAGES” */
  function isMyMemoryDistinctLangError(detail, translatedText) {
    return /PLEASE SELECT TWO DISTINCT LANGUAGES/i.test(String(detail || '') + ' ' + String(translatedText || ''));
  }

  const mymemoryAdapter = {
    async translate(provider, texts, ctx) {
      const email = getFieldValue(provider, 'email');
      const out = [];
      for (let i = 0; i < texts.length; i++) {
        if (ctx.signal && ctx.signal.aborted) throw makeError('请求已取消', 'ABORTED');
        const parts = splitByBytes(texts[i], 480);
        let joined = '';
        for (let j = 0; j < parts.length; j++) {
          const q = parts[j].trim();
          if (!q) continue;
          const langpair = myMemoryLangPair(ctx.sourceLang, ctx.targetLang);
          if (!langpair) {
            // 明确指定了源语言且与目标语言相同：原样保留，不请求接口
            joined += q;
            continue;
          }
          let url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(q) + '&langpair=' + encodeURIComponent(langpair);
          if (email) url += '&de=' + encodeURIComponent(email);
          const res = await httpRequest({ method: 'GET', url: url, timeout: ctx.timeout, signal: ctx.signal });
          let data = null;
          try { data = JSON.parse(res.text); } catch (e) {}
          const rawTr = data && data.responseData && data.responseData.translatedText;
          const tr = rawTr === undefined || rawTr === null ? '' : String(rawTr);
          const details = data && data.responseDetails ? String(data.responseDetails) : '';
          if (data && isMyMemoryDistinctLangError(details, tr)) {
            // 服务端自动检测后认为原文已是目标语言：保留原文，不当作失败，也不把这条英文报错当作译文
            joined += q;
            continue;
          }
          if (!data || !data.responseData) throw makeError('MyMemory 返回异常（HTTP ' + res.status + '）', 'BAD_RESPONSE');
          const status = Number(data.responseStatus);
          if (status !== 200 || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(tr)) {
            let detail = details || tr || ('状态 ' + status);
            if (res.status === 429 || /USED ALL AVAILABLE FREE TRANSLATIONS/i.test(detail + ' ' + tr)) {
              detail = '今日免费额度已用完（HTTP 429，共享 IP 更容易触发；可填写邮箱提高额度，或换用其他引擎）';
            } else if (/QUERY LENGTH LIMIT/i.test(detail + ' ' + tr)) {
              detail = '单次查询超过免费接口长度限制';
            }
            throw makeError('MyMemory：' + detail, 'API', { status: res.status });
          }
          joined += tr;
        }
        out.push(joined);
      }
      return out;
    }
  };

  /* ------------------------------ LibreTranslate ------------------------------ */

  const LIBRE_LANG = { 'zh-CN': 'zh', 'zh-TW': 'zh', 'en': 'en', 'ja': 'ja', 'ko': 'ko', 'fr': 'fr', 'de': 'de', 'es': 'es', 'ru': 'ru', 'pt': 'pt', 'it': 'it', 'ar': 'ar', 'th': 'th', 'vi': 'vi', 'id': 'id', 'tr': 'tr', 'nl': 'nl', 'pl': 'pl', 'uk': 'uk', 'hi': 'hi' };

  async function libreOnce(provider, q, sourceLang, targetLang, ctx) {
    const baseUrl = (getFieldValue(provider, 'baseUrl') || 'https://libretranslate.com').replace(/\/+$/, '');
    const body = {
      q: q,
      source: sourceLang && sourceLang !== 'auto' ? (LIBRE_LANG[sourceLang] || sourceLang) : 'auto',
      target: LIBRE_LANG[targetLang] || targetLang,
      format: 'text'
    };
    const key = getFieldValue(provider, 'apiKey');
    if (key) body.api_key = key;
    const data = await httpJson({
      method: 'POST', url: baseUrl + '/translate',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), timeout: ctx.timeout, signal: ctx.signal
    });
    if (!data || typeof data.translatedText !== 'string') throw makeError('LibreTranslate 返回格式异常', 'BAD_RESPONSE');
    return data.translatedText;
  }

  const libreAdapter = {
    async translate(provider, texts, ctx) {
      ensureProviderConfigured(provider);
      if (texts.length === 1) return [await libreOnce(provider, texts[0], ctx.sourceLang, ctx.targetLang, ctx)];
      const full = await libreOnce(provider, texts.join('\n'), ctx.sourceLang, ctx.targetLang, ctx);
      const parts = splitJoinedTranslation(full, texts.length);
      if (parts.every(function (p) { return p != null; })) return parts;
      const out = [];
      for (let i = 0; i < texts.length; i++) {
        if (ctx.signal && ctx.signal.aborted) throw makeError('请求已取消', 'ABORTED');
        out.push(await libreOnce(provider, texts[i], ctx.sourceLang, ctx.targetLang, ctx));
      }
      return out;
    }
  };

  /* ------------------------------ DeepLX（自建 / 公共实例） ------------------------------ */

  const DEEPLX_TARGET = { 'zh-CN': 'ZH-HANS', 'zh-TW': 'ZH-HANT', 'en': 'EN-US', 'ja': 'JA', 'ko': 'KO', 'fr': 'FR', 'de': 'DE', 'es': 'ES', 'ru': 'RU', 'pt': 'PT-PT', 'it': 'IT', 'ar': 'AR', 'tr': 'TR', 'nl': 'NL', 'pl': 'PL', 'uk': 'UK', 'vi': 'VI' };
  const DEEPLX_SOURCE = { 'zh-CN': 'ZH', 'zh-TW': 'ZH', 'en': 'EN', 'ja': 'JA', 'ko': 'KO', 'fr': 'FR', 'de': 'DE', 'es': 'ES', 'ru': 'RU', 'pt': 'PT', 'it': 'IT', 'ar': 'AR', 'tr': 'TR', 'nl': 'NL', 'pl': 'PL', 'uk': 'UK', 'vi': 'VI' };

  async function deeplxOnce(provider, q, sourceLang, targetLang, ctx) {
    let baseUrl = (getFieldValue(provider, 'baseUrl') || '').replace(/\/+$/, '');
    if (!baseUrl) throw makeError('未填写 DeepLX 服务地址', 'CONFIG');
    baseUrl = baseUrl.replace(/\/translate$/i, '');
    const body = {
      text: q,
      target_lang: DEEPLX_TARGET[targetLang] || String(targetLang || '').toUpperCase()
    };
    if (sourceLang && sourceLang !== 'auto') body.source_lang = DEEPLX_SOURCE[sourceLang] || String(sourceLang).toUpperCase();
    const headers = { 'Content-Type': 'application/json' };
    const token = getFieldValue(provider, 'token');
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const data = await httpJson({
      method: 'POST', url: baseUrl + '/translate', headers: headers,
      body: JSON.stringify(body), timeout: ctx.timeout, signal: ctx.signal
    });
    if (data && data.code !== undefined && Number(data.code) !== 200) {
      throw makeError('DeepLX 错误 ' + data.code + '：' + (data.message || '未知错误'), 'API');
    }
    let out = data && data.data;
    if (Array.isArray(out)) out = out.join('\n');
    if (typeof out !== 'string' || !out.trim()) throw makeError('DeepLX 返回格式异常', 'BAD_RESPONSE');
    return out;
  }

  const deeplxAdapter = {
    async translate(provider, texts, ctx) {
      ensureProviderConfigured(provider);
      if (texts.length === 1) return [await deeplxOnce(provider, texts[0], ctx.sourceLang, ctx.targetLang, ctx)];
      const full = await deeplxOnce(provider, texts.join('\n'), ctx.sourceLang, ctx.targetLang, ctx);
      const parts = splitJoinedTranslation(full, texts.length);
      if (parts.every(function (p) { return p != null; })) return parts;
      const out = [];
      for (let i = 0; i < texts.length; i++) {
        if (ctx.signal && ctx.signal.aborted) throw makeError('请求已取消', 'ABORTED');
        out.push(await deeplxOnce(provider, texts[i], ctx.sourceLang, ctx.targetLang, ctx));
      }
      return out;
    }
  };

  /* ------------------------------ 适配器注册表 ------------------------------ */

  const ADAPTERS = {
    'openai': openaiAdapter,
    'anthropic': anthropicAdapter,
    'gemini': geminiAdapter,
    'deepl': deeplAdapter,
    'microsoft': microsoftAdapter,
    'baidu': baiduAdapter,
    'youdao': youdaoAdapter,
    'googlefree': googleFreeAdapter,
    'mymemory': mymemoryAdapter,
    'libre': libreAdapter,
    'deeplx': deeplxAdapter
  };

  function getAdapterForProvider(provider) {
    const preset = getPresetOf(provider);
    if (!preset) throw makeError('未知的引擎预设：' + (provider && provider.preset), 'CONFIG');
    const adapter = ADAPTERS[preset.adapter];
    if (!adapter) throw makeError('尚未实现该引擎的适配器：' + preset.adapter, 'CONFIG');
    return adapter;
  }