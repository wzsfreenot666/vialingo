// ==UserScript==
// @name         ViaLingo · 译语
// @name:en      ViaLingo - Translator for Via Browser
// @namespace    https://github.com/wzsfreenot666/vialingo
// @version      0.2.1
// @description  为安卓 Via 浏览器打造的第三方翻译增强脚本：划词翻译、网页双语对照 / 全文翻译，可自由接入 29 个主流大模型与翻译 API（OpenAI 兼容、DeepSeek、通义千问、豆包、智谱、Kimi、Gemini、Claude、百度、有道、DeepL、微软等）
// @description:en  A lightweight userscript that adds selection translation and full-page bilingual translation to Via Browser, with 29 pluggable LLM / translation API providers.
// @author       ViaLingo
// @license      MIT
// @homepageURL  https://github.com/wzsfreenot666/vialingo
// @supportURL   https://github.com/wzsfreenot666/vialingo/issues
// @match        *://*/*
// @run-at       document-idle
// @grant        none
// @noframes
// ==/UserScript==

/*
 * ViaLingo (译语) - v0.2.1
 * 开源协议：MIT License
 * 项目主页：https://github.com/wzsfreenot666/vialingo
 *
 * 说明：本脚本为 Via 浏览器内置的用户脚本环境设计（@grant none，页面上下文直接运行），
 * 同时兼容 Tampermonkey / Violentmonkey 等桌面端油猴环境。
 */

(function () {
  'use strict';

  const SCRIPT_VERSION = '0.2.1';

  /* ============================================================================
   * ★★★ 源码配置区（SOURCE_CONFIG）★★★
   * ----------------------------------------------------------------------------
   * Via 浏览器没有 GM_setValue，localStorage 又受同源策略限制（换个网站配置就没了），
   * 所以把引擎 / 密钥直接写在这里，就能在所有网站上全局生效。
   *
   * 两种改法（任选其一）：
   *   1. 直接照下面的例子，往 providers 数组里加一项；
   *   2. 打开脚本设置 → “设置 → 导出配置”，把导出的 JSON 粘到下面（替换整个对象）。
   *
   * 配置优先级：本域名的面板保存值  >  本源码配置区  >  内置默认值
   * （如在面板里改过东西又想恢复成这里的配置：设置 → “重置本域名设置”）
   *
   * ⚠ 提醒：写进源码的 API Key 会跟着脚本文件一起公开，分享脚本前记得删掉密钥！
   * ========================================================================== */
  const SOURCE_CONFIG = {
    // 默认使用的引擎 id（留空则用内置免费引擎）
    activeProviderId: '',

    // 目标语言：zh-CN 简体中文 | zh-TW 繁体中文 | en 英语 | ja 日语 | ko 韩语 ...
    targetLang: 'zh-CN',

    // 网页翻译模式：'bilingual' 双语对照 | 'replace' 替换原文
    pageMode: 'bilingual',

    // 在这里预置你的 API 引擎（示例，取消注释并填入你自己的密钥即可）：
    // providers: [
    //   { id: 'my-deepseek', preset: 'deepseek', name: 'DeepSeek', apiKey: 'sk-xxxxxxxx', model: 'deepseek-chat' },
    //   { id: 'my-qwen',     preset: 'qwen',     name: '通义千问',   apiKey: 'sk-xxxxxxxx', model: 'qwen-turbo' },
    //   { id: 'my-baidu',    preset: 'baidu',    name: '百度翻译',   appId: '2024xxxx', apiKey: 'xxxxxxxx' },
    //   { id: 'my-openai',   preset: 'openai',   name: 'OpenAI',     apiKey: 'sk-xxxxxxxx', model: 'gpt-4o-mini' }
    // ],
    providers: [],
  };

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

/* ============================================================================
   * 15 - 摘要算法（纯 JS 同步实现，不依赖 crypto.subtle，兼容非安全上下文）
   *   md5()   —— 百度翻译签名
   *   sha256()—— 有道智云 v3 签名
   * ========================================================================== */

  function utf8Bytes(str) {
    str = String(str);
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code < 0x80) {
        bytes.push(code);
      } else if (code < 0x800) {
        bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
        const next = str.charCodeAt(++i);
        const cp = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      }
    }
    return bytes;
  }

  function rotl32(x, n) { return ((x << n) | (x >>> (32 - n))) >>> 0; }
  function rotr32(x, n) { return ((x >>> n) | (x << (32 - n))) >>> 0; }

  const MD5_S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ];
  const MD5_K = (function () {
    const K = new Array(64);
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
    return K;
  })();

  function md5(input) {
    const bytes = utf8Bytes(input);
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    const lo = bitLen >>> 0;
    const hi = Math.floor(bitLen / 4294967296) >>> 0;
    bytes.push(lo & 0xff, (lo >>> 8) & 0xff, (lo >>> 16) & 0xff, (lo >>> 24) & 0xff);
    bytes.push(hi & 0xff, (hi >>> 8) & 0xff, (hi >>> 16) & 0xff, (hi >>> 24) & 0xff);

    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const M = new Array(16);
    for (let off = 0; off < bytes.length; off += 64) {
      for (let i = 0; i < 16; i++) {
        M[i] = (bytes[off + i * 4] | (bytes[off + i * 4 + 1] << 8) | (bytes[off + i * 4 + 2] << 16) | (bytes[off + i * 4 + 3] << 24)) >>> 0;
      }
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        F = (F + A + MD5_K[i] + M[g]) >>> 0;
        A = D; D = C; C = B;
        B = (B + rotl32(F, MD5_S[i])) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    const out = [a0, b0, c0, d0];
    let hex = '';
    for (let i = 0; i < 4; i++) {
      const v = out[i];
      hex += (v & 0xff).toString(16).padStart(2, '0')
        + ((v >>> 8) & 0xff).toString(16).padStart(2, '0')
        + ((v >>> 16) & 0xff).toString(16).padStart(2, '0')
        + ((v >>> 24) & 0xff).toString(16).padStart(2, '0');
    }
    return hex;
  }

  const SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function sha256(input) {
    const bytes = utf8Bytes(input);
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    const hi = Math.floor(bitLen / 4294967296) >>> 0;
    const lo = bitLen >>> 0;
    bytes.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
    bytes.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);

    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const W = new Array(64);
    for (let off = 0; off < bytes.length; off += 64) {
      for (let i = 0; i < 16; i++) {
        W[i] = ((bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3]) >>> 0;
      }
      for (let i = 16; i < 64; i++) {
        const s0 = rotr32(W[i - 15], 7) ^ rotr32(W[i - 15], 18) ^ (W[i - 15] >>> 3);
        const s1 = rotr32(W[i - 2], 17) ^ rotr32(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + SHA256_K[i] + W[i]) >>> 0;
        const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e;
        e = (d + temp1) >>> 0;
        d = c; c = b; b = a;
        a = (temp1 + temp2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    let hex = '';
    for (let i = 0; i < 8; i++) hex += ('00000000' + (H[i] >>> 0).toString(16)).slice(-8);
    return hex;
  }

/* ============================================================================
   * 20 - 网络层（页面上下文 XHR；支持 CORS 代理模板与取消）
   * ========================================================================== */

  function makeError(message, code, extra) {
    const err = new Error(message);
    err.vlCode = code || 'ERROR';
    if (extra) Object.assign(err, extra);
    return err;
  }

  /** 用配置里的代理模板改写请求地址，例如 https://proxy.example/?url={url} */
  function applyProxyTemplate(rawUrl) {
    const proxy = APP_CONFIG && APP_CONFIG.http && APP_CONFIG.http.proxy;
    if (!proxy) return rawUrl;
    const p = String(proxy).trim();
    if (!p) return rawUrl;
    if (p.indexOf('{url}') >= 0) return p.split('{url}').join(encodeURIComponent(rawUrl));
    return p.replace(/\/?$/, '/') + rawUrl.replace(/^https?:\/\//, '');
  }

  function parseResponseHeaders(raw) {
    const out = {};
    if (!raw) return out;
    raw.trim().split(/[\r\n]+/).forEach(function (line) {
      const idx = line.indexOf(':');
      if (idx > 0) out[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
    });
    return out;
  }

  /**
   * 发送一个 HTTP 请求
   * @returns {Promise<{status:number, statusText:string, text:string, headers:object}>}
   */
  function httpRequest(opts) {
    const method = (opts.method || 'GET').toUpperCase();
    const timeout = opts.timeout || (APP_CONFIG && APP_CONFIG.http && APP_CONFIG.http.timeout) || 60000;
    const url = applyProxyTemplate(opts.url);
    const signal = opts.signal || null;

    return new Promise(function (resolve, reject) {
      if (signal && signal.aborted) {
        reject(makeError('请求已取消', 'ABORTED'));
        return;
      }
      let xhr;
      try { xhr = new XMLHttpRequest(); } catch (e) { reject(makeError('当前环境不支持 XMLHttpRequest', 'ENV')); return; }
      let settled = false;
      let onAbort = null;

      function cleanup() {
        if (signal && onAbort && typeof signal.removeEventListener === 'function') {
          try { signal.removeEventListener('abort', onAbort); } catch (e) {}
        }
      }
      function fail(err) {
        if (settled) return;
        settled = true; cleanup();
        reject(err);
      }
      function done(val) {
        if (settled) return;
        settled = true; cleanup();
        resolve(val);
      }

      try {
        xhr.open(method, url, true);
        xhr.timeout = timeout;
        xhr.withCredentials = false;
        if (opts.responseType) {
          try { xhr.responseType = opts.responseType; } catch (e) {}
        }
        const headers = opts.headers || {};
        Object.keys(headers).forEach(function (k) {
          if (headers[k] === undefined || headers[k] === null) return;
          try { xhr.setRequestHeader(k, String(headers[k])); } catch (e) { logWarn('设置请求头失败: ' + k); }
        });
        xhr.onload = function () {
          let text = '';
          try {
            if (opts.responseType && opts.responseType !== 'text') text = xhr.response;
            else text = xhr.responseText || '';
          } catch (e) { text = ''; }
          done({ status: xhr.status, statusText: xhr.statusText || '', text: text, headers: parseResponseHeaders(xhr.getAllResponseHeaders()) });
        };
        xhr.onerror = function () {
          fail(makeError('网络请求失败（可能是跨域 CORS 限制、网络不可达或接口被拦截）', 'NETWORK'));
        };
        xhr.ontimeout = function () {
          fail(makeError('请求超时（' + Math.round(timeout / 1000) + ' 秒）', 'TIMEOUT'));
        };
        xhr.onabort = function () {
          fail(makeError('请求已取消', 'ABORTED'));
        };
        if (signal) {
          if (typeof signal.addEventListener === 'function') {
            onAbort = function () { try { xhr.abort(); } catch (e) {} };
            signal.addEventListener('abort', onAbort, { once: true });
          }
          if (signal.aborted) { try { xhr.abort(); } catch (e) {} return; }
        }
        xhr.send(opts.body === undefined ? null : opts.body);
      } catch (e) {
        fail(makeError('请求发送失败：' + (e && e.message ? e.message : e), 'REQUEST'));
      }
    });
  }

  /** 从各种错误响应结构里尽力提取可读信息 */
  function extractApiError(data, text, status) {
    if (data) {
      if (typeof data === 'string') return data;
      if (data.error) {
        if (typeof data.error === 'string') return data.error;
        if (data.error.message) return data.error.message;
      }
      if (data.message) return data.message;
      if (data.error_msg) return data.error_msg + (data.error_code ? ' (' + data.error_code + ')' : '');
      if (data.errorMsg) return data.errorMsg;
      if (data.msg) return data.msg;
      if (data.detail) {
        if (typeof data.detail === 'string') return data.detail;
        if (data.detail.message) return data.detail.message;
      }
      if (data.base_resp && data.base_resp.status_msg) return data.base_resp.status_msg;
    }
    if (text) return String(text).replace(/\s+/g, ' ').slice(0, 200);
    return 'HTTP ' + status;
  }

  /** 发送请求并解析 JSON；非 2xx 时抛出带接口错误信息的 Error */
  async function httpJson(opts) {
    const res = await httpRequest(opts);
    let data = null;
    try { data = JSON.parse(res.text); } catch (e) {}
    if (res.status < 200 || res.status >= 300) {
      const msg = extractApiError(data, res.text, res.status);
      throw makeError('HTTP ' + res.status + '：' + msg, 'HTTP', { status: res.status, data: data });
    }
    if (data === null) {
      throw makeError('接口返回的不是合法 JSON：' + String(res.text || '').slice(0, 120), 'BAD_JSON');
    }
    return data;
  }

/* ============================================================================
   * 25 - 语言表
   * 统一语言代码（脚本内部 & 用户选择）→ 各家 API 的代码在各适配器里做映射
   * ========================================================================== */

  const LANGUAGES = [
    { code: 'zh-CN', label: '简体中文', native: '简体中文', en: 'Simplified Chinese' },
    { code: 'zh-TW', label: '繁體中文', native: '繁體中文', en: 'Traditional Chinese' },
    { code: 'en', label: '英语', native: 'English', en: 'English' },
    { code: 'ja', label: '日语', native: '日本語', en: 'Japanese' },
    { code: 'ko', label: '韩语', native: '한국어', en: 'Korean' },
    { code: 'fr', label: '法语', native: 'Français', en: 'French' },
    { code: 'de', label: '德语', native: 'Deutsch', en: 'German' },
    { code: 'es', label: '西班牙语', native: 'Español', en: 'Spanish' },
    { code: 'ru', label: '俄语', native: 'Русский', en: 'Russian' },
    { code: 'pt', label: '葡萄牙语', native: 'Português', en: 'Portuguese' },
    { code: 'it', label: '意大利语', native: 'Italiano', en: 'Italian' },
    { code: 'ar', label: '阿拉伯语', native: 'العربية', en: 'Arabic' },
    { code: 'th', label: '泰语', native: 'ไทย', en: 'Thai' },
    { code: 'vi', label: '越南语', native: 'Tiếng Việt', en: 'Vietnamese' },
    { code: 'id', label: '印尼语', native: 'Bahasa Indonesia', en: 'Indonesian' },
    { code: 'tr', label: '土耳其语', native: 'Türkçe', en: 'Turkish' },
    { code: 'nl', label: '荷兰语', native: 'Nederlands', en: 'Dutch' },
    { code: 'pl', label: '波兰语', native: 'Polski', en: 'Polish' },
    { code: 'uk', label: '乌克兰语', native: 'Українська', en: 'Ukrainian' },
    { code: 'hi', label: '印地语', native: 'हिन्दी', en: 'Hindi' }
  ];

  const LANG_MAP_BY_CODE = {};
  LANGUAGES.forEach(function (l) { LANG_MAP_BY_CODE[l.code] = l; });

  function getLanguageName(code) {
    const l = LANG_MAP_BY_CODE[code];
    return l ? l.native + ' (' + l.label + ')' : code;
  }

  function getLanguageEnName(code) {
    const l = LANG_MAP_BY_CODE[code];
    return l ? l.en : code;
  }

  function getLanguageLabel(code) {
    const l = LANG_MAP_BY_CODE[code];
    return l ? l.label : code;
  }

  /**
   * 生成 <select> 的 <option> 列表
   * opts: { allowEmpty, emptyLabel, compact }
   *   allowEmpty: 在列表顶部加入空值选项，用于“取消选择目标语言”
   *   compact:    只显示中文标签（简体中文 / 英语），避免下拉框被 “简体中文 · 简体中文” 撑长
   */
  function buildLanguageOptions(selectEl, selected, includeAuto, opts) {
    opts = opts || {};
    selectEl.textContent = '';
    if (opts.allowEmpty) {
      const o = document.createElement('option');
      o.value = '';
      o.textContent = opts.emptyLabel || '不选择目标语言（取消选择）';
      if (!selected) o.selected = true;
      selectEl.appendChild(o);
    }
    if (includeAuto) {
      const o = document.createElement('option');
      o.value = 'auto';
      o.textContent = '自动检测';
      if (selected === 'auto') o.selected = true;
      selectEl.appendChild(o);
    }
    LANGUAGES.forEach(function (l) {
      const o = document.createElement('option');
      o.value = l.code;
      o.textContent = opts.compact ? l.label : (l.label === l.native ? l.label : l.label + ' · ' + l.native);
      if (l.code === selected) o.selected = true;
      selectEl.appendChild(o);
    });
  }

  /** 无依赖的简易语种识别（备用；MyMemory 已改用服务端 autodetect） */
  function detectLanguageSimple(text) {
    const s = String(text || '');
    if (/[\u3040-\u30ff]/.test(s)) return 'ja';
    if (/[\uac00-\ud7af]/.test(s)) return 'ko';
    if (/[\u4e00-\u9fff]/.test(s)) return 'zh-CN';
    if (/[\u0400-\u04ff]/.test(s)) return 'ru';
    if (/[\u0600-\u06ff]/.test(s)) return 'ar';
    if (/[\u0e00-\u0e7f]/.test(s)) return 'th';
    if (/[A-Za-z]/.test(s)) return 'en';
    return 'en';
  }

/* ============================================================================
   * 30 - 服务商预设（Provider Presets）
   * 新增一个服务商：在 PRESETS 里加一项，并在 35-adapters.js 的 ADAPTERS 中实现对应适配器
   * 每个预设带 tier / rank / badge 元数据：
   *   tier: 'cn'   国内直连、个人推荐（按便捷度排序）
   *         'free' 免费额度 / 免密钥 / 开源自建（按便捷度排序）
   *         'global' 海外服务（国内直连通常不可用，界面默认折叠）
   *   rank: 同一 tier 内的推荐顺序（越小越靠前）
   * ========================================================================== */

  function field(key, label, opts) {
    return Object.assign({ key: key, label: label, type: 'text', required: true }, opts || {});
  }

  function llmFields(apiKeyOptional) {
    return [
      field('apiKey', apiKeyOptional ? 'API Key（可留空）' : 'API Key', { type: 'password', placeholder: apiKeyOptional ? '免密钥可留空' : 'sk-...', required: !apiKeyOptional }),
      field('baseUrl', '接口地址 Base URL', { placeholder: 'https://.../v1', hint: '一般以 /v1 结尾；如使用了中转 / 镜像服务，改成对应地址' }),
      field('model', '模型名称 Model', { placeholder: '例如 gpt-4o-mini / deepseek-chat' })
    ];
  }

  function llmPreset(id, name, baseUrl, model, note, docs, opts) {
    const p = {
      id: id,
      adapter: 'openai',
      group: 'llm',
      name: name,
      tag: 'OpenAI 兼容',
      defaults: { baseUrl: baseUrl, model: model },
      fields: llmFields(opts && opts.apiKeyOptional),
      note: note || '',
      docs: docs || ''
    };
    if (opts && opts.modelPlaceholder) p.fields[2].placeholder = opts.modelPlaceholder;
    if (opts && opts.modelRequired === false) p.fields[2].required = false;
    if (opts && opts.apiKeyLabel) p.fields[0].label = opts.apiKeyLabel;
    return p;
  }

  const PRESETS = [
    /* ------------------------------ 大模型（OpenAI 兼容协议） ------------------------------ */
    llmPreset('deepseek', 'DeepSeek 深度求索', 'https://api.deepseek.com/v1', 'deepseek-chat',
      '国内直连、价格低；deepseek-chat 速度快，翻译够用', 'https://platform.deepseek.com/api_keys'),
    llmPreset('qwen', '通义千问 Qwen', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen-turbo',
      '阿里云百炼 OpenAI 兼容模式；qwen-turbo 有新人免费额度、速度快', 'https://bailian.console.aliyun.com/'),
    llmPreset('doubao', '豆包 Doubao（火山方舟）', 'https://ark.cn-beijing.volces.com/api/v3', '',
      '火山方舟接口；模型处填写模型 ID（如豆包模型名）或推理接入点 ID（ep-xxx）', 'https://console.volcengine.com/ark',
      { modelPlaceholder: '模型 ID 或接入点 ep-xxxxxxxx' }),
    llmPreset('zhipu', '智谱 GLM', 'https://open.bigmodel.cn/api/paas/v4', 'glm-4-flash',
      'glm-4-flash 免费、响应快，适合网页翻译', 'https://open.bigmodel.cn/'),
    llmPreset('moonshot', 'Kimi / Moonshot', 'https://api.moonshot.cn/v1', 'moonshot-v1-8k',
      '长文本理解好，适合长段落翻译', 'https://platform.moonshot.cn/'),
    llmPreset('siliconflow', '硅基流动 SiliconFlow', 'https://api.siliconflow.cn/v1', 'Qwen/Qwen2.5-7B-Instruct',
      '聚合多家开源模型，部分小模型免费', 'https://cloud.siliconflow.cn/'),
    llmPreset('modelscope', '魔搭社区 ModelScope', 'https://api-inference.modelscope.cn/v1', 'Qwen/Qwen3.8-Flash-Next',
      '魔搭免费推理 API；国内直连，有每日免费调用额度（以魔搭控制台为准）', 'https://modelscope.cn/my/myaccesstoken',
      { apiKeyLabel: 'API Key（魔搭 Access Token）' }),
    llmPreset('groq', 'Groq', 'https://api.groq.com/openai/v1', 'llama-3.1-8b-instant',
      '推理速度极快（海外服务，有免费额度）', 'https://console.groq.com/'),
    llmPreset('openrouter', 'OpenRouter', 'https://openrouter.ai/api/v1', 'openai/gpt-4o-mini',
      '一个 Key 调用几百个模型，支持浏览器直连；可选择带 :free 后缀的免费模型', 'https://openrouter.ai/keys'),
    llmPreset('mistral', 'Mistral AI', 'https://api.mistral.ai/v1', 'mistral-small-latest',
      '欧洲模型服务商，有免费额度（海外服务）', 'https://console.mistral.ai/'),
    llmPreset('xai', 'xAI Grok', 'https://api.x.ai/v1', 'grok-2-latest',
      'Grok 系列模型（海外服务）', 'https://console.x.ai/'),
    llmPreset('nvidia', 'NVIDIA NIM', 'https://integrate.api.nvidia.com/v1', 'qwen/qwen4-35b-a3b',
      'NVIDIA 免费 API 端点，注册可领 Key；浏览器跨域可能受限，失败时需配 CORS 代理', 'https://build.nvidia.com/'),
    llmPreset('openai', 'OpenAI', 'https://api.openai.com/v1', 'gpt-4o-mini',
      'GPT 系列官方接口，翻译质量稳定（海外服务）', 'https://platform.openai.com/api-keys'),
    llmPreset('hunyuan', '腾讯混元 Hunyuan', 'https://api.hunyuan.cloud.tencent.com/v1', 'hunyuan-turbos-latest',
      '腾讯混元 OpenAI 兼容接口', 'https://cloud.tencent.com/product/hunyuan'),
    llmPreset('spark', '讯飞星火 Spark', 'https://spark-api-open.xf-yun.com/v1', 'generalv3.5',
      '讯飞星火 OpenAI 兼容接口', 'https://xinghuo.xfyun.cn/sparkapi'),
    llmPreset('ollama', 'Ollama（本地模型）', 'http://localhost:11434/v1', 'qwen2.5',
      '电脑上跑 Ollama 时可用；手机通过局域网访问电脑请把 localhost 换成电脑 IP', 'https://ollama.com/',
      { apiKeyOptional: true }),
    llmPreset('lmstudio', 'LM Studio（本地模型）', 'http://localhost:1234/v1', 'local-model',
      '电脑上运行 LM Studio 的本地推理服务', 'https://lmstudio.ai/', { apiKeyOptional: true }),
    llmPreset('custom-openai', '自定义 OpenAI 兼容接口', '', '',
      '任何兼容 /chat/completions 的服务（自建网关、One-API、中转站等）', '', { apiKeyOptional: true, modelPlaceholder: '模型名称' }),

    /* ------------------------------ 专用翻译 / 大模型原生协议 ------------------------------ */
    {
      id: 'gemini', adapter: 'gemini', group: 'llm', name: 'Google Gemini', tag: 'Google 原生接口',
      defaults: { model: 'gemini-2.0-flash' },
      fields: [
        field('apiKey', 'API Key', { type: 'password', placeholder: 'AIza...' }),
        field('model', '模型名称 Model', { placeholder: 'gemini-2.0-flash' })
      ],
      note: 'Google AI Studio 提供免费额度；注意国内直连可能需网络条件', docs: 'https://aistudio.google.com/apikey'
    },
    {
      id: 'anthropic', adapter: 'anthropic', group: 'llm', name: 'Anthropic Claude', tag: 'Anthropic 原生接口',
      defaults: { model: 'claude-3-5-haiku-latest' },
      fields: [
        field('apiKey', 'API Key', { type: 'password', placeholder: 'sk-ant-...' }),
        field('model', '模型名称 Model', { placeholder: 'claude-3-5-haiku-latest' })
      ],
      note: 'Claude 翻译长文很自然；支持浏览器直连（已带 direct-browser-access 头）；海外服务', docs: 'https://console.anthropic.com/'
    },
    {
      id: 'deepl', adapter: 'deepl', group: 'mt', name: 'DeepL', tag: '机器翻译',
      defaults: {},
      fields: [field('apiKey', 'API Key', { type: 'password', placeholder: 'xxxxxxxx-xxxx-...:fx' })],
      note: '免费版 Key 以 :fx 结尾，自动走 api-free.deepl.com；每月 50 万字符免费；浏览器跨域可能需代理', docs: 'https://www.deepl.com/your-account/keys'
    },
    {
      id: 'microsoft', adapter: 'microsoft', group: 'mt', name: '微软翻译 Azure Translator', tag: '机器翻译',
      defaults: {},
      fields: [
        field('apiKey', '密钥 Key', { type: 'password', placeholder: 'Azure Translator 订阅密钥' }),
        field('region', '区域 Region', { required: false, placeholder: '例如 eastasia（全局资源可留空）' })
      ],
      note: 'Azure AI Translator，每月 200 万字符免费层；通常可直接调用', docs: 'https://portal.azure.com/'
    },
    {
      id: 'baidu', adapter: 'baidu', group: 'mt', name: '百度翻译', tag: '机器翻译',
      defaults: {},
      fields: [
        field('appId', 'APP ID', { placeholder: '百度翻译开放平台应用的 APP ID' }),
        field('apiKey', '密钥 Secret Key', { type: 'password', placeholder: '应用的密钥' })
      ],
      note: '国内服务、个人开发者有免费额度；接口无 CORS 头，Via 中需在「设置 → 高级」配置 CORS 代理', docs: 'https://fanyi-api.baidu.com/'
    },
    {
      id: 'youdao', adapter: 'youdao', group: 'mt', name: '有道智云翻译', tag: '机器翻译',
      defaults: {},
      fields: [
        field('appKey', '应用 ID（appKey）', { placeholder: '有道智云应用 ID' }),
        field('appSecret', '应用密钥（appSecret）', { type: 'password', placeholder: '有道智云应用密钥' })
      ],
      note: '有道文本翻译 API（v3 签名）；有免费体验额度；接口无 CORS 头，需配置 CORS 代理', docs: 'https://ai.youdao.com/'
    },
    {
      id: 'googlefree', adapter: 'googlefree', group: 'free', name: 'Google 翻译（免费接口）', tag: '免密钥',
      defaults: {}, fields: [],
      note: '免密钥、免注册；非官方接口，国内网络通常无法访问，稳定性不保证', docs: ''
    },
    {
      id: 'mymemory', adapter: 'mymemory', group: 'free', name: 'MyMemory（免费接口）', tag: '免密钥',
      defaults: {},
      fields: [field('email', '邮箱（可选，提高免费额度）', { required: false, placeholder: 'you@example.com' })],
      note: '免密钥；每天免费额度（匿名约 5000 字符/天，填邮箱更多）；共享 IP 容易 429 限流，超时会自动停止本次翻译', docs: 'https://mymemory.translated.net/'
    },
    {
      id: 'llm7', adapter: 'openai', group: 'free', name: 'LLM7 免费大模型', tag: '免密钥',
      defaults: { baseUrl: 'https://api.llm7.io/v1', model: 'mistral-Nemo-Instruct-2407' },
      fields: llmFields(true),
      note: '免密钥、浏览器可直连；免费 Token 额度有限（用尽会 429，等待重置或换模型）；注册 Key 可提高额度', docs: 'https://llm7.io/'
    },
    {
      id: 'deeplx', adapter: 'deeplx', group: 'free', name: 'DeepLX（自建 / 公共实例）', tag: '免密钥',
      defaults: {},
      fields: [
        field('baseUrl', 'DeepLX 服务地址', { placeholder: 'http://192.168.1.10:1188 或公共实例地址', hint: '只填到端口/域名即可，适配器会自动拼接 /translate' }),
        field('token', '访问 Token（可选）', { type: 'password', required: false, placeholder: '自建时开启 -token 才需要填写' })
      ],
      note: '开源 DeepLX 项目（DeepL 免费通道），无需 API Key；需自行部署或寻找可用公共实例，公共实例可能失效/限流', docs: 'https://deeplx.owo.network/'
    },
    {
      id: 'libretranslate', adapter: 'libre', group: 'free', name: 'LibreTranslate', tag: '开源 / 自建',
      defaults: { baseUrl: 'https://libretranslate.com' },
      fields: [
        field('baseUrl', '服务地址', { placeholder: 'https://libretranslate.com 或你的自建地址' }),
        field('apiKey', 'API Key（可选）', { type: 'password', required: false, placeholder: '公共实例 / 自建实例可能不需要' })
      ],
      note: '开源机器翻译，可自建；官方公共实例可能需要 API Key 或限流，建议填自己的实例地址', docs: 'https://libretranslate.com/'
    }
  ];

  /* ------------------------------ 分组与排序元数据 ------------------------------ */
  const PRESET_META = {
    // 国内直连 / 个人推荐：按便捷程度排序
    zhipu: { tier: 'cn', rank: 10, badge: '免费主力' },
    qwen: { tier: 'cn', rank: 11, badge: '新人免费额度' },
    deepseek: { tier: 'cn', rank: 12, badge: '超低价' },
    doubao: { tier: 'cn', rank: 13, badge: '有免费额度' },
    siliconflow: { tier: 'cn', rank: 14, badge: '部分模型免费' },
    modelscope: { tier: 'cn', rank: 15, badge: '免费调用额度' },
    spark: { tier: 'cn', rank: 16, badge: '有免费额度' },
    hunyuan: { tier: 'cn', rank: 17, badge: '国内直连' },
    moonshot: { tier: 'cn', rank: 18, badge: '国内直连' },
    ollama: { tier: 'cn', rank: 20, badge: '本地免费' },
    lmstudio: { tier: 'cn', rank: 21, badge: '本地免费' },
    'custom-openai': { tier: 'cn', rank: 22, badge: '自定义 / 中转' },

    // 免费额度 / 免密钥：按便捷程度排序
    microsoft: { tier: 'free', rank: 10, badge: '每月 200 万字免费' },
    deepl: { tier: 'free', rank: 11, badge: '每月 50 万字免费' },
    llm7: { tier: 'free', rank: 12, badge: '免密钥 · 有额度限制' },
    mymemory: { tier: 'free', rank: 13, badge: '免密钥 · 每日额度' },
    baidu: { tier: 'free', rank: 14, badge: '免费额度 · 需代理' },
    youdao: { tier: 'free', rank: 15, badge: '免费体验 · 需代理' },
    deeplx: { tier: 'free', rank: 16, badge: '免密钥 · 需可用实例' },
    libretranslate: { tier: 'free', rank: 17, badge: '开源 · 可自建' },

    // 海外服务：界面默认折叠
    gemini: { tier: 'global', rank: 10, badge: '有免费额度' },
    openrouter: { tier: 'global', rank: 11, badge: '有免费模型' },
    groq: { tier: 'global', rank: 12, badge: '有免费额度' },
    mistral: { tier: 'global', rank: 13, badge: '有免费额度' },
    nvidia: { tier: 'global', rank: 14, badge: '免费 API 额度' },
    openai: { tier: 'global', rank: 15, badge: '海外' },
    anthropic: { tier: 'global', rank: 16, badge: '海外' },
    xai: { tier: 'global', rank: 17, badge: '海外' },
    googlefree: { tier: 'global', rank: 18, badge: '免密钥' }
  };

  PRESETS.forEach(function (p) {
    const meta = PRESET_META[p.id] || { tier: 'global', rank: 99, badge: p.tag || '' };
    p.tier = meta.tier;
    p.rank = meta.rank;
    p.badge = meta.badge || p.tag || '';
  });

  const PRESET_MAP = {};
  PRESETS.forEach(function (p) { PRESET_MAP[p.id] = p; });

  function getPreset(id) {
    return PRESET_MAP[id] || null;
  }

  function getPresetTier(p) {
    if (!p) return 'global';
    return (p.tier === 'cn' || p.tier === 'free' || p.tier === 'global') ? p.tier : 'global';
  }

  function getPresetsByTier(tier) {
    return PRESETS.filter(function (p) { return getPresetTier(p) === tier; })
      .sort(function (a, b) { return (a.rank || 999) - (b.rank || 999); });
  }

  function presetGroupLabel(group) {
    if (group === 'llm') return '大模型（LLM）';
    if (group === 'mt') return '专业机器翻译';
    return '免密钥 / 开源';
  }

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

/* ============================================================================
   * 60 - Shadow DOM 样式
   * ========================================================================== */

  const SHADOW_CSS = `
.vl-app {
  --vl-accent: #4f7cff;
  --vl-accent-2: #7c5cff;
  --vl-bg: #ffffff;
  --vl-bg-soft: #f3f5fb;
  --vl-card: #ffffff;
  --vl-text: #14171f;
  --vl-sub: #667085;
  --vl-border: rgba(15, 23, 42, 0.11);
  --vl-danger: #e5484d;
  --vl-ok: #16a34a;
  --vl-shadow: 0 18px 50px rgba(15, 23, 42, 0.24);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  font-size: 14px;
  line-height: 1.5;
  color: var(--vl-text);
  -webkit-text-size-adjust: 100%;
  text-align: left;
  letter-spacing: 0;
}
.vl-app[data-theme="dark"] {
  --vl-bg: #171a22;
  --vl-bg-soft: #222634;
  --vl-card: #1c202b;
  --vl-text: #eef1f7;
  --vl-sub: #98a2b3;
  --vl-border: rgba(255, 255, 255, 0.12);
  --vl-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
}
.vl-app, .vl-app * { box-sizing: border-box; }
.vl-hidden { display: none !important; }

/* 悬浮球：停靠时缩到屏幕边缘，只露出约 2/3 个圆，尽量不挡文字 */
.vl-ball {
  position: fixed;
  width: 42px;
  height: 42px;
  border: 0;
  border-radius: 50%;
  background: linear-gradient(135deg, #4f7cff 0%, #7c5cff 100%);
  color: #fff;
  font-family: inherit;
  font-size: 15px;
  font-weight: 700;
  line-height: 1;
  box-shadow: 0 5px 16px rgba(79, 124, 255, 0.38), 0 2px 5px rgba(0, 0, 0, 0.16);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2147483000;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  cursor: pointer;
  padding: 0;
  margin: 0;
  outline: none;
  transition: left 0.24s cubic-bezier(0.2, 0.8, 0.2, 1), top 0.24s cubic-bezier(0.2, 0.8, 0.2, 1), transform 0.15s ease, opacity 0.15s ease;
}
/* 扩大触控热区（不改变视觉大小）：贴边露出 28px 时，可点区域向屏幕内延伸 */
.vl-ball::before {
  content: "";
  position: absolute;
  inset: -10px;
  border-radius: 50%;
}
.vl-ball-txt {
  display: block;
  position: relative;
  pointer-events: none;
  transition: transform 0.2s ease;
}
.vl-ball[data-side="left"] .vl-ball-txt { transform: translateX(7px); }
.vl-ball[data-side="right"] .vl-ball-txt { transform: translateX(-7px); }
.vl-ball:active { transform: scale(0.93); }
.vl-ball.vl-dragging { cursor: grabbing; opacity: 0.92; transform: scale(1.08); transition: transform 0.15s ease, opacity 0.15s ease; }
.vl-ball.vl-dragging .vl-ball-txt { transform: translateX(0); }

/* 划词后的“译”气泡 */
.vl-bubble {
  position: fixed;
  min-width: 44px;
  height: 44px;
  padding: 0 12px;
  border: 0;
  border-radius: 22px;
  background: linear-gradient(135deg, #4f7cff 0%, #7c5cff 100%);
  color: #fff;
  font-family: inherit;
  font-size: 15px;
  font-weight: 700;
  box-shadow: 0 6px 20px rgba(79, 124, 255, 0.45), 0 2px 6px rgba(0, 0, 0, 0.2);
  z-index: 2147483600;
  display: none;
  align-items: center;
  justify-content: center;
  gap: 4px;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-user-select: none;
  user-select: none;
  outline: none;
  margin: 0;
  line-height: 1;
}
.vl-bubble.vl-show { display: inline-flex; }
.vl-bubble:active { transform: scale(0.94); }

/* 遮罩 */
.vl-mask {
  position: fixed;
  top: 0; right: 0; bottom: 0; left: 0;
  background: rgba(8, 12, 22, 0.42);
  z-index: 2147483500;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease;
}
.vl-mask.vl-open { opacity: 1; pointer-events: auto; }

/* 主面板（底部抽屉） */
.vl-panel {
  position: fixed;
  left: 50%;
  bottom: 0;
  width: 100%;
  max-width: 560px;
  max-height: 84vh;
  background: var(--vl-bg);
  color: var(--vl-text);
  border-radius: 22px 22px 0 0;
  box-shadow: var(--vl-shadow);
  z-index: 2147483550;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transform: translate(-50%, 105%);
  transition: transform 0.26s cubic-bezier(0.2, 0.8, 0.2, 1);
  padding-bottom: env(safe-area-inset-bottom, 0px);
  border: 1px solid var(--vl-border);
  border-bottom: 0;
}
.vl-panel.vl-open { transform: translate(-50%, 0); }
@media (min-width: 700px) {
  .vl-panel { bottom: 18px; border-radius: 22px; border-bottom: 1px solid var(--vl-border); }
  .vl-panel:not(.vl-open) { transform: translate(-50%, 115%); }
}

.vl-panel-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 15px 16px 8px 18px;
  flex-shrink: 0;
}
.vl-logo {
  width: 32px; height: 32px; border-radius: 10px; flex-shrink: 0;
  background: linear-gradient(135deg, #4f7cff 0%, #7c5cff 100%);
  color: #fff; font-weight: 700; font-size: 16px;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 4px 10px rgba(79, 124, 255, 0.3);
}
.vl-head-text { flex: 1; min-width: 0; }
.vl-title { font-size: 16.5px; font-weight: 700; line-height: 1.25; }
.vl-title small { font-weight: 500; color: var(--vl-sub); font-size: 12px; margin-left: 4px; }
.vl-subtitle { font-size: 11.5px; color: var(--vl-sub); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vl-icon-btn {
  width: 34px; height: 34px; border-radius: 50%; border: 0; flex-shrink: 0;
  background: var(--vl-bg-soft); color: var(--vl-sub);
  font-size: 18px; line-height: 1; display: flex; align-items: center; justify-content: center;
  cursor: pointer; font-family: inherit; padding: 0; margin: 0;
}
.vl-icon-btn:active { transform: scale(0.94); }

.vl-tabs { display: flex; gap: 6px; padding: 4px 16px 8px; flex-shrink: 0; }
.vl-tab {
  flex: 1; padding: 9px 4px; border: 0; border-radius: 11px; background: transparent;
  color: var(--vl-sub); font-family: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer;
}
.vl-tab.vl-active { background: var(--vl-bg-soft); color: var(--vl-accent); }

.vl-body {
  flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch;
  padding: 4px 16px 20px 16px;
}
.vl-body::-webkit-scrollbar { width: 5px; }
.vl-body::-webkit-scrollbar-thumb { background: var(--vl-border); border-radius: 3px; }

.vl-section-title {
  font-size: 12px; font-weight: 600; color: var(--vl-sub);
  margin: 14px 2px 8px; letter-spacing: 0.02em;
}
.vl-section-title:first-child { margin-top: 6px; }
.vl-card {
  background: var(--vl-card); border: 1px solid var(--vl-border);
  border-radius: 15px; padding: 13px; margin-bottom: 10px;
}
.vl-row { display: flex; align-items: center; gap: 10px; }
.vl-row.vl-wrap { flex-wrap: wrap; }
.vl-grow { flex: 1; min-width: 0; }
.vl-col { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; }
.vl-col:last-child { margin-bottom: 0; }
.vl-label { font-size: 12.5px; color: var(--vl-sub); font-weight: 500; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.vl-hint { font-size: 11.5px; color: var(--vl-sub); line-height: 1.5; }

.vl-input, .vl-select, .vl-textarea {
  width: 100%; border: 1px solid var(--vl-border); background: var(--vl-bg); color: var(--vl-text);
  border-radius: 10px; padding: 10px 12px; font-family: inherit; font-size: 14px; line-height: 1.4;
  outline: none; margin: 0; -webkit-appearance: none; appearance: none;
}
.vl-select {
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5L6 6.5L11 1.5' stroke='%23667085' stroke-width='1.8' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: right 12px center; padding-right: 32px;
}
.vl-input:focus, .vl-select:focus, .vl-textarea:focus {
  border-color: var(--vl-accent); box-shadow: 0 0 0 3px rgba(79, 124, 255, 0.15);
}
.vl-textarea { min-height: 110px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.55; white-space: pre; }
.vl-select-sm {
  width: auto; min-width: 116px; max-width: 64%; padding: 6px 26px 6px 10px;
  font-size: 12.5px; line-height: 1.3; border-radius: 9px;
  background-position: right 9px center;
}
.vl-inline-field {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--vl-border);
}
.vl-inline-field .vl-label { flex: 1; min-width: 0; }
.vl-preset-fold {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  width: 100%; text-align: left; padding: 10px 12px; margin: 10px 0 6px;
  border: 1px dashed var(--vl-border); border-radius: 12px; background: var(--vl-bg-soft);
  color: var(--vl-text); font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer;
  line-height: 1.4;
}
.vl-preset-fold.vl-open { border-style: solid; }
.vl-preset-fold:active { transform: scale(0.99); }

.vl-btn {
  border: 0; border-radius: 12px; padding: 9px 13px; font-family: inherit; font-size: 13.5px; font-weight: 600;
  background: var(--vl-bg-soft); color: var(--vl-text); cursor: pointer; line-height: 1.3;
  touch-action: manipulation; transition: transform 0.12s ease, opacity 0.12s ease; white-space: nowrap;
}
.vl-btn:active { transform: scale(0.97); }
.vl-btn[disabled] { opacity: 0.5; pointer-events: none; }
.vl-btn-primary {
  background: linear-gradient(135deg, #4f7cff 0%, #7c5cff 100%); color: #fff;
  box-shadow: 0 6px 16px rgba(79, 124, 255, 0.28);
}
.vl-btn-ghost { background: transparent; color: var(--vl-sub); border: 1px solid var(--vl-border); }
.vl-btn-danger { background: rgba(229, 72, 77, 0.1); color: var(--vl-danger); }
.vl-btn-ok { background: rgba(22, 163, 74, 0.12); color: var(--vl-ok); }
.vl-btn-block { width: 100%; padding: 13px 16px; font-size: 15px; border-radius: 14px; }
.vl-btn-small { padding: 6px 10px; font-size: 12px; border-radius: 9px; }
.vl-btn-row { display: flex; gap: 8px; flex-wrap: wrap; }
.vl-btn-row .vl-btn { flex: 1; min-width: 72px; }

.vl-seg { display: flex; background: var(--vl-bg-soft); border-radius: 12px; padding: 3px; gap: 2px; }
.vl-seg-item {
  flex: 1; text-align: center; padding: 8px 6px; font-size: 13px; border-radius: 9px;
  color: var(--vl-sub); background: transparent; border: 0; font-family: inherit; cursor: pointer; font-weight: 500;
}
.vl-seg-item.vl-active { background: var(--vl-bg); color: var(--vl-text); font-weight: 600; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.1); }

.vl-switch { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 5px 0; cursor: pointer; font-size: 14px; }
.vl-switch input { position: absolute; opacity: 0; width: 0; height: 0; }
.vl-switch-track {
  width: 42px; height: 24px; border-radius: 12px; background: #cbd2e0; position: relative; flex-shrink: 0; transition: background 0.18s ease;
}
.vl-switch-track::after {
  content: ""; position: absolute; width: 20px; height: 20px; border-radius: 50%; background: #fff;
  top: 2px; left: 2px; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25); transition: transform 0.18s ease;
}
.vl-switch input:checked + .vl-switch-track { background: var(--vl-accent); }
.vl-switch input:checked + .vl-switch-track::after { transform: translateX(18px); }
.vl-app[data-theme="dark"] .vl-switch-track { background: #3a4256; }

.vl-progress { height: 8px; border-radius: 4px; background: var(--vl-bg-soft); overflow: hidden; margin: 8px 0 6px; }
.vl-progress-bar { height: 100%; width: 0; border-radius: 4px; background: linear-gradient(90deg, #4f7cff, #7c5cff); transition: width 0.25s ease; }

.vl-badge {
  display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 999px;
  font-size: 10.5px; font-weight: 600; line-height: 1.5; white-space: nowrap;
  background: rgba(79, 124, 255, 0.12); color: var(--vl-accent);
}
.vl-badge-warn { background: rgba(245, 158, 11, 0.16); color: #b45309; }
.vl-badge-ok { background: rgba(22, 163, 74, 0.13); color: var(--vl-ok); }
.vl-app[data-theme="dark"] .vl-badge-warn { color: #fbbf24; }
.vl-app[data-theme="dark"] .vl-badge-ok { color: #4ade80; }

.vl-provider {
  display: flex; gap: 10px; align-items: flex-start; padding: 12px; margin-bottom: 8px;
  border: 1px solid var(--vl-border); border-radius: 14px; background: var(--vl-card);
}
.vl-provider.vl-provider-active { border-color: var(--vl-accent); box-shadow: 0 0 0 2px rgba(79, 124, 255, 0.13); }
.vl-provider-info { flex: 1; min-width: 0; }
.vl-provider-name { font-size: 14px; font-weight: 600; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.vl-provider-meta { font-size: 11.5px; color: var(--vl-sub); margin-top: 3px; word-break: break-all; line-height: 1.45; }
.vl-provider-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }

.vl-preset-item {
  display: block; width: 100%; text-align: left; padding: 10px 12px; margin-bottom: 6px;
  border: 1px solid var(--vl-border); border-radius: 12px; background: var(--vl-card); color: var(--vl-text);
  font-family: inherit; cursor: pointer;
}
.vl-preset-item:active { background: var(--vl-bg-soft); }
.vl-preset-name { font-size: 13.5px; font-weight: 600; }
.vl-preset-note { font-size: 11.5px; color: var(--vl-sub); margin-top: 2px; line-height: 1.45; }

.vl-note { font-size: 12px; color: var(--vl-sub); line-height: 1.55; }
.vl-error { font-size: 12.5px; color: var(--vl-danger); line-height: 1.55; white-space: pre-wrap; word-break: break-word; }
.vl-success { font-size: 12.5px; color: var(--vl-ok); line-height: 1.55; white-space: pre-wrap; word-break: break-word; }
.vl-empty { text-align: center; color: var(--vl-sub); font-size: 13px; padding: 22px 10px; line-height: 1.6; }
.vl-divider { height: 1px; background: var(--vl-border); margin: 12px 0; }

/* 划词翻译结果抽屉 */
.vl-sheet {
  position: fixed; left: 50%; bottom: 0; width: 100%; max-width: 560px; max-height: 72vh;
  background: var(--vl-bg); color: var(--vl-text); border-radius: 22px 22px 0 0;
  box-shadow: var(--vl-shadow); z-index: 2147483560; display: flex; flex-direction: column; overflow: hidden;
  transform: translate(-50%, 105%); transition: transform 0.26s cubic-bezier(0.2, 0.8, 0.2, 1);
  padding-bottom: env(safe-area-inset-bottom, 0px); border: 1px solid var(--vl-border); border-bottom: 0;
}
.vl-sheet.vl-open { transform: translate(-50%, 0); }
@media (min-width: 700px) {
  .vl-sheet { bottom: 18px; border-radius: 22px; border-bottom: 1px solid var(--vl-border); }
  .vl-sheet:not(.vl-open) { transform: translate(-50%, 115%); }
}
.vl-sheet-head { display: flex; align-items: center; gap: 8px; padding: 14px 16px 6px; flex-shrink: 0; }
.vl-sheet-title { font-size: 14px; font-weight: 700; flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.vl-sheet-body { padding: 4px 16px 6px; overflow-y: auto; -webkit-overflow-scrolling: touch; flex: 1; }
.vl-source-text {
  font-size: 13px; color: var(--vl-sub); background: var(--vl-bg-soft); border-radius: 12px;
  padding: 10px 12px; margin-bottom: 10px; white-space: pre-wrap; word-break: break-word;
  max-height: 130px; overflow-y: auto; line-height: 1.55;
}
.vl-result-text { font-size: 16px; line-height: 1.68; white-space: pre-wrap; word-break: break-word; min-height: 26px; }
.vl-loading { display: flex; align-items: center; gap: 8px; color: var(--vl-sub); font-size: 13.5px; padding: 8px 0; }
.vl-spinner {
  width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--vl-border);
  border-top-color: var(--vl-accent); animation: vl-spin 0.9s linear infinite; flex-shrink: 0;
}
@keyframes vl-spin { to { transform: rotate(360deg); } }
.vl-sheet-actions { display: flex; gap: 8px; padding: 10px 16px 16px; flex-shrink: 0; }
.vl-sheet-actions .vl-btn { flex: 1; }

/* Toast */
.vl-toast {
  position: fixed; left: 50%; bottom: calc(104px + env(safe-area-inset-bottom, 0px));
  transform: translate(-50%, 16px); max-width: 86vw; padding: 9px 15px; border-radius: 999px;
  background: rgba(17, 24, 39, 0.93); color: #fff; font-size: 13px; line-height: 1.4; text-align: center;
  z-index: 2147483646; opacity: 0; pointer-events: none; transition: opacity 0.2s ease, transform 0.2s ease;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28); word-break: break-word;
}
.vl-toast.vl-show { opacity: 1; transform: translate(-50%, 0); }
`;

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

/* ============================================================================
   * 80 - 启动入口
   * ========================================================================== */

  function bootstrapViaLingo() {
    try {
      if (window.__ViaLingo__ && window.__ViaLingo__.version) return;
      loadConfig();
      VLUI.init();
      SelectionWatcher.init();
      window.__ViaLingo__ = {
        version: SCRIPT_VERSION,
        getConfig: function () { return APP_CONFIG; },
        loadConfig: loadConfig,
        saveConfig: saveConfig,
        resetLocalConfig: resetLocalConfig,
        exportConfigText: exportConfigText,
        importConfigText: importConfigText,
        translateSingle: translateSingle,
        translateTextsWithProvider: translateTextsWithProvider,
        testProviderConnection: testProviderConnection,
        PageTranslator: PageTranslator,
        SelectionWatcher: SelectionWatcher,
        VLUI: VLUI,
        PRESETS: PRESETS,
        getPreset: getPreset,
        getPresetsByTier: getPresetsByTier,
        md5: md5,
        sha256: sha256,
        parseNumberedResponse: parseNumberedResponse,
        StorageLayer: StorageLayer,
        clearTranslationCache: clearTranslationCache
      };
      logWarn('已加载 v' + SCRIPT_VERSION);
    } catch (e) {
      logError('初始化失败：', e);
    }
  }

  (function () {
    // 只在顶层页面运行（Via 的脚本一般在主文档执行；这里再防御一下 iframe）
    try {
      if (window.top !== window.self) return;
    } catch (e) { return; }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootstrapViaLingo, { once: true });
    } else {
      bootstrapViaLingo();
    }
  })();

  // 单元测试钩子（仅当测试环境显式定义了全局函数时生效，不产生任何实际影响）
  try {
    if (typeof globalThis.__VIALINGO_TEST_HOOK__ === 'function') {
      globalThis.__VIALINGO_TEST_HOOK__({
        md5: md5, sha256: sha256, parseNumberedResponse: parseNumberedResponse,
        splitByBytes: splitByBytes, chunkTextList: chunkTextList, deepMerge: deepMerge,
        youdaoTruncate: youdaoTruncate, PRESETS: PRESETS, getPreset: getPreset, getPresetsByTier: getPresetsByTier,
        DEFAULT_CONFIG: createDefaultConfig(), normalizeConfig: normalizeConfig,
        checkProviderConfig: checkProviderConfig, detectLanguageSimple: detectLanguageSimple,
        myMemoryLangPair: myMemoryLangPair, isMyMemoryDistinctLangError: isMyMemoryDistinctLangError,
        getConnectionTestText: getConnectionTestText
      });
    }
  } catch (e) {}

})();

