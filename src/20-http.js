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