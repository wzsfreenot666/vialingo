/* ============================================================================
   * 10 - 通用工具
   * ========================================================================== */

  const LOG_PREFIX = '[ViaLingo]';
  function logWarn() {
    try { console.warn.apply(console, [LOG_PREFIX].concat(Array.prototype.slice.call(arguments))); } catch (e) {}
  }
  function logError() {
    try { console.error.apply(console, [LOG_PREFIX].concat(Array.prototype.slice.call(arguments))); } catch (e) {}
  }

  function isPlainObject(v) {
    return !!v && typeof v === 'object' && Object.prototype.toString.call(v) === '[object Object]';
  }

  function deepClone(v) {
    if (v === undefined) return undefined;
    try { return JSON.parse(JSON.stringify(v)); } catch (e) { return v; }
  }

  /** 递归合并：对象逐键合并，数组 / 基本类型直接覆盖 */
  function deepMerge(base, override) {
    if (override === undefined) return deepClone(base);
    if (!isPlainObject(base) || !isPlainObject(override)) return deepClone(override);
    const out = deepClone(base);
    Object.keys(override).forEach(function (k) {
      const ov = override[k];
      if (ov === undefined) return;
      if (isPlainObject(ov) && isPlainObject(out[k])) out[k] = deepMerge(out[k], ov);
      else out[k] = deepClone(ov);
    });
    return out;
  }

  function uid(prefix) {
    const rand = Math.random().toString(36).slice(2, 8);
    return (prefix || 'id') + '_' + Date.now().toString(36) + rand;
  }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function debounce(fn, ms) {
    let timer = null;
    return function () {
      const args = arguments, self = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

  function escapeRegExp(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function byteLengthUtf8(str) {
    let bytes = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c < 0x80) bytes += 1;
      else if (c < 0x800) bytes += 2;
      else if (c >= 0xd800 && c <= 0xdbff) { bytes += 4; i++; }
      else bytes += 3;
    }
    return bytes;
  }

  /** 按 UTF-8 字节数切分长文本（尽量在句子结束处断开），用于有字节上限的接口（如 MyMemory 500B） */
  function splitByBytes(text, maxBytes) {
    if (byteLengthUtf8(text) <= maxBytes) return [text];
    const parts = [];
    let start = 0;
    while (start < text.length) {
      let bytes = 0, i = start, lastBreak = -1;
      while (i < text.length) {
        const c = text.charCodeAt(i);
        let step = 1, extra = 1;
        if (c < 0x80) extra = 1;
        else if (c < 0x800) extra = 2;
        else if (c >= 0xd800 && c <= 0xdbff) { extra = 4; step = 2; }
        else extra = 3;
        if (bytes + extra > maxBytes) break;
        bytes += extra;
        const ch = text.charAt(i);
        if (' \t\n，。！？；,.!?;'.indexOf(ch) >= 0) lastBreak = i + 1;
        i += step;
      }
      if (i >= text.length) { parts.push(text.slice(start)); break; }
      let cut = i;
      if (lastBreak > start) cut = lastBreak;
      if (cut <= start) cut = i;
      parts.push(text.slice(start, cut));
      start = cut;
    }
    return parts.filter(function (p) { return p.length > 0; });
  }

  /** 简单 HTML 转义（仅在需要拼 innerHTML 时使用；常规场景优先 textContent） */
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /** 轻量 DOM 构造器：h('div', { class: 'x', onclick: fn }, child1, 'text') */
  function h(tag, props) {
    const el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        const v = props[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'class' || k === 'className') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'dataset' && typeof v === 'object') Object.assign(el.dataset, v);
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, v);
      });
    }
    for (let i = 2; i < arguments.length; i++) {
      const c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      if (Array.isArray(c)) { c.forEach(function (x) { if (x) el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); }); }
      else if (typeof c === 'string' || typeof c === 'number') el.appendChild(document.createTextNode(String(c)));
      else el.appendChild(c);
    }
    return el;
  }

  /** 把一段文本复制到剪贴板（多种降级路径，适配 Via / WebView） */
  function copyText(text) {
    return new Promise(function (resolve) {
      try {
        if (typeof GM_setClipboard === 'function') {
          GM_setClipboard(text, 'text/plain');
          resolve(true);
          return;
        }
      } catch (e) {}
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { resolve(true); }, function () { resolve(fallbackCopy(text)); });
        return;
      }
      resolve(fallbackCopy(text));
    });
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      (document.body || document.documentElement).appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  /** 去掉大模型可能带出来的思考过程标签 */
  function stripThinking(text) {
    if (!text) return '';
    return String(text)
      .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
      .replace(/^[\s\S]*?<\/think(?:ing)?>\s*/i, '')
      .trim();
  }

  /** 把文本压成单行（用于批量编号翻译） */
  function flattenText(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  function isProbablyTranslatable(text) {
    if (!text) return false;
    const t = text.trim();
    if (!t) return false;
    // 必须包含至少一个字母类字符（含中日韩文字）
    try { return /\p{L}/u.test(t); } catch (e) { return /[A-Za-z\u00C0-\u024F\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(t); }
  }

  function truncate(str, max) {
    str = String(str == null ? '' : str);
    if (str.length <= max) return str;
    return str.slice(0, Math.max(0, max - 1)) + '…';
  }