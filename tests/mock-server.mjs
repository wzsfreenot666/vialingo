#!/usr/bin/env node
/**
 * 本地 Mock 服务：提供测试页面 + 模拟 OpenAI 兼容接口（用于自动化测试，不依赖外网）
 * 运行：node tests/mock-server.mjs   （默认端口 8765，可用 PORT 环境变量修改）
 */
import http from 'node:http';

const PORT = Number(process.env.PORT || 8765);
const stats = { chatRequests: 0, lastUserPrompt: '', lastModel: '' };

const PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ViaLingo Test Article</title>
<style>
  body { margin: 0; padding: 18px 16px 120px; font-family: Georgia, "Times New Roman", serif; line-height: 1.7; background: #fbfaf7; color: #1f2328; }
  h1 { font-size: 24px; line-height: 1.3; }
  .meta { color: #6b7280; font-size: 13px; font-family: sans-serif; margin-bottom: 18px; }
  p { font-size: 16px; }
  pre { background: #101418; color: #d7e0ea; padding: 12px; border-radius: 10px; overflow: auto; font-size: 13px; }
  .card { border: 1px solid #e5e0d5; border-radius: 12px; padding: 12px 14px; background: #fff; }
  ul { padding-left: 22px; }
</style>
</head>
<body>
  <h1 id="title">The Future of Open Source Translation</h1>
  <div class="meta">By ViaLingo Test Desk · 5 min read</div>
  <p id="p1">Open source software has changed the way people around the world access information.</p>
  <p id="p2">With a handful of API keys, anyone can build a translation tool that fits their own workflow. <a href="#">Read the documentation</a> to learn more.</p>
  <div class="card">
    <p id="p3">Small tools do one thing well. A good translator should stay out of your way and let you read peacefully.</p>
    <ul>
      <li id="li1">Fast and lightweight</li>
      <li id="li2">Works with your own API keys</li>
      <li id="li3">Open source and community driven</li>
    </ul>
  </div>
  <pre id="pre1"><code id="code">const answer = 42; // should not be translated</code></pre>
  <p class="notranslate" id="nt">Brand Name Should Stay</p>
  <div aria-hidden="true" id="hidden">hidden icon text</div>
  <p id="p4">The same sentence can appear twice. <span>Repeated phrase</span> and <span>Repeated phrase</span>.</p>
  <button id="btn1">Should skip button</button>
  <div style="height: 300px"></div>
</body>
</html>`;

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => resolve(data));
  });
}

function mockTranslate(userPrompt) {
  const lines = String(userPrompt || '').split('\n');
  const out = [];
  for (const line of lines) {
    const m = line.match(/^\[(\d+)\]\s?(.*)$/);
    if (m) out.push('[' + m[1] + '] 【译】' + m[2]);
  }
  if (!out.length) return '【译】' + userPrompt;
  return out.join('\n');
}

const server = http.createServer(async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const url = new URL(req.url, 'http://localhost');
  const send = (code, body, type = 'application/json; charset=utf-8') => {
    res.writeHead(code, { 'Content-Type': type });
    res.end(body);
  };

  if (url.pathname === '/__ping') return send(200, 'ok', 'text/plain');
  if (url.pathname === '/__stats') return send(200, JSON.stringify(stats));
  if (url.pathname === '/__reset') { stats.chatRequests = 0; stats.lastUserPrompt = ''; stats.lastModel = ''; return send(200, 'ok', 'text/plain'); }
  if (url.pathname === '/test.html' || url.pathname === '/') return send(200, PAGE_HTML, 'text/html; charset=utf-8');

  if (req.method === 'POST' && url.pathname === '/v1/chat/completions') {
    const raw = await readBody(req);
    let body = {};
    try { body = JSON.parse(raw); } catch (e) {}
    stats.chatRequests++;
    stats.lastModel = body.model || '';
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const user = messages.filter((m) => m && m.role === 'user').pop();
    const userPrompt = user ? String(user.content || '') : '';
    stats.lastUserPrompt = userPrompt;
    if (body.model === 'mock-error') {
      return send(401, JSON.stringify({ error: { message: 'Invalid API key (mock)', type: 'invalid_request_error' } }));
    }
    const content = mockTranslate(userPrompt);
    return send(200, JSON.stringify({
      id: 'chatcmpl-mock', object: 'chat.completion', created: 0, model: body.model || 'mock-model',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 }
    }));
  }

  return send(404, JSON.stringify({ error: { message: 'Not found: ' + url.pathname } }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('[mock] Listening on http://127.0.0.1:' + PORT);
});