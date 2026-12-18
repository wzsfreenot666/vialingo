#!/usr/bin/env node
/**
 * 单元测试：在 Node 的 vm 沙箱里加载构建产物（不启动 UI），通过测试钩子验证纯函数逻辑
 * 运行：node tests/unit_test.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

// vm 沙箱里创建的数组/对象原型与宿主不同，这里统一转成 JSON 再比较
function plain(v) { return JSON.parse(JSON.stringify(v)); }

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const code = readFileSync(join(root, 'dist/vialingo.user.js'), 'utf8');

let T = null;
const sandbox = {
  console,
  setTimeout, clearTimeout,
  document: { readyState: 'loading', addEventListener() {}, removeEventListener() {} },
  navigator: {}
};
sandbox.window = sandbox;
sandbox.self = sandbox;
sandbox.globalThis = sandbox;
sandbox.__VIALINGO_TEST_HOOK__ = (api) => { T = api; };
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: 'vialingo.user.js' });
assert.ok(T, '测试钩子没有收到 API');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { console.error('  ✗ ' + name + '\n    ' + (e && e.stack || e)); process.exitCode = 1; }
}

console.log('crypto:');
test('md5 known vectors', () => {
  assert.equal(T.md5(''), 'd41d8cd98f00b204e9800998ecf8427e');
  assert.equal(T.md5('abc'), '900150983cd24fb0d6963f7d28e17f72');
  assert.equal(T.md5('hello'), '5d41402abc4b2a76b9719d911017c592');
  assert.equal(T.md5('The quick brown fox jumps over the lazy dog'), '9e107d9d372bb6826bd81d3542a419d6');
});
test('md5 utf-8 & long inputs', () => {
  for (const s of ['你好，世界', '百度翻译 APP ID + 密钥签名测试', 'a'.repeat(1000), '😀 emoji 🚀 test']) {
    assert.equal(T.md5(s), crypto.createHash('md5').update(s, 'utf8').digest('hex'));
  }
});
test('sha256 known vectors & random strings', () => {
  assert.equal(T.sha256(''), crypto.createHash('sha256').update('').digest('hex'));
  assert.equal(T.sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  for (const s of ['有道智云 v3 签名', 'x'.repeat(333), '', '😀']) {
    assert.equal(T.sha256(s), crypto.createHash('sha256').update(s, 'utf8').digest('hex'));
  }
});

console.log('youdao sign helper:');
test('youdaoTruncate', () => {
  assert.equal(T.youdaoTruncate('short'), 'short');
  const q = '1234567890abcdefghij1234567890'; // len 30
  assert.equal(T.youdaoTruncate(q), '1234567890' + 30 + 'abcdefghij'.slice(0, 0) + q.slice(-10));
});

console.log('LLM response parsing:');
test('single segment with marker', () => {
  const out = T.parseNumberedResponse('[0] 你好，世界', 1);
  assert.deepEqual(plain(out), ['你好，世界']);
});
test('single segment without marker & 译文 prefix', () => {
  assert.deepEqual(plain(T.parseNumberedResponse('译文：Hello world', 1)), ['Hello world']);
});
test('batch numbered lines', () => {
  const out = T.parseNumberedResponse('[0] 第一段\n[1] 第二段\n[2] 第三段', 3);
  assert.deepEqual(plain(out), ['第一段', '第二段', '第三段']);
});
test('batch markdown / multiline / out of order', () => {
  const out = T.parseNumberedResponse('**[1]** 第二段内容\n继续第二段\n\n**[0]** 第一段', 2);
  assert.deepEqual(plain(out), ['第一段', '第二段内容\n继续第二段']);
});
test('missing items become null', () => {
  const out = T.parseNumberedResponse('[0] 只有第一段', 3);
  assert.equal(out[0], '只有第一段');
  assert.equal(out[1], null);
  assert.equal(out[2], null);
});
test('code fence is stripped', () => {
  const out = T.parseNumberedResponse('```\n[0] one\n[1] two\n```', 2);
  assert.deepEqual(plain(out), ['one', 'two']);
});

console.log('utils:');
test('splitByBytes respects byte limit and reassembles', () => {
  const text = 'This is a long sentence. 这是一个很长的句子，用来测试按字节切分。Hello world! '.repeat(6);
  const parts = T.splitByBytes(text, 120);
  assert.ok(parts.length > 1);
  for (const p of parts) assert.ok(Buffer.byteLength(p, 'utf8') <= 120, 'part exceeds 120 bytes');
  assert.equal(parts.join(''), text);
});
test('chunkTextList respects limits', () => {
  const texts = Array.from({ length: 95 }, (_, i) => 'text ' + i);
  const chunks = plain(T.chunkTextList(texts, 5000, 40));
  assert.equal(chunks.length, 3);
  assert.ok(chunks.every((c) => c.length <= 40));
  assert.equal(chunks.flat().length, 95);
});
test('deepMerge replaces arrays & merges objects', () => {
  const a = { x: { a: 1, b: 2 }, arr: [1, 2, 3] };
  const b = { x: { b: 9 }, arr: [7] };
  assert.deepEqual(plain(T.deepMerge(a, b)), { x: { a: 1, b: 9 }, arr: [7] });
});
test('detectLanguageSimple', () => {
  assert.equal(T.detectLanguageSimple('Hello world'), 'en');
  assert.equal(T.detectLanguageSimple('你好世界'), 'zh-CN');
  assert.equal(T.detectLanguageSimple('こんにちは'), 'ja');
  assert.equal(T.detectLanguageSimple('안녕하세요'), 'ko');
});

console.log('MyMemory & connection test:');
test('MyMemory uses server-side autodetect and skips identical explicit languages', () => {
  assert.equal(T.myMemoryLangPair('auto', 'zh-CN'), 'autodetect|zh-CN');
  assert.equal(T.myMemoryLangPair('', 'en'), 'autodetect|en');
  assert.equal(T.myMemoryLangPair('zh-CN', 'zh-CN'), null);
  assert.equal(T.myMemoryLangPair('en', 'EN'), null);
  assert.equal(T.myMemoryLangPair('zh-CN', 'en'), 'zh-CN|en');
});
test('MyMemory detects distinct-language warning text', () => {
  assert.equal(T.isMyMemoryDistinctLangError('PLEASE SELECT TWO DISTINCT LANGUAGES', ''), true);
  assert.equal(T.isMyMemoryDistinctLangError('', 'PLEASE SELECT TWO DISTINCT LANGUAGES'), true);
  assert.equal(T.isMyMemoryDistinctLangError('', '你好，世界'), false);
});
test('connection test sentence differs from target language', () => {
  assert.equal(T.getConnectionTestText('zh-CN'), 'Hello, world! This is a ViaLingo connection test.');
  assert.equal(T.getConnectionTestText('en'), '你好，世界！这是 ViaLingo 的连接测试。');
  assert.equal(T.getConnectionTestText('en-US'), '你好，世界！这是 ViaLingo 的连接测试。');
  assert.notEqual(T.getConnectionTestText('en'), T.getConnectionTestText('zh-CN'));
});

console.log('presets & config:');
test('presets are valid and unique', () => {
  const ids = new Set();
  const adapters = new Set(['openai', 'anthropic', 'gemini', 'deepl', 'microsoft', 'baidu', 'youdao', 'googlefree', 'mymemory', 'libre', 'deeplx']);
  assert.ok(T.PRESETS.length >= 29, 'should ship 29+ presets, got ' + T.PRESETS.length);
  for (const p of T.PRESETS) {
    assert.ok(!ids.has(p.id), 'duplicate preset id ' + p.id);
    ids.add(p.id);
    assert.ok(adapters.has(p.adapter), 'unknown adapter ' + p.adapter + ' for ' + p.id);
    assert.ok(Array.isArray(p.fields));
    for (const f of p.fields) assert.ok(f.key && f.label, 'bad field in ' + p.id);
    assert.ok(['cn', 'free', 'global'].includes(p.tier), 'bad tier for ' + p.id);
    assert.ok(typeof p.rank === 'number', 'missing rank for ' + p.id);
    assert.ok(p.badge, 'missing badge for ' + p.id);
  }
});
test('presets sorted by convenience inside tiers; overseas last & separate', () => {
  const cn = T.getPresetsByTier('cn');
  const free = T.getPresetsByTier('free');
  const global = T.getPresetsByTier('global');
  assert.ok(cn.length >= 10 && free.length >= 8 && global.length >= 8);
  for (const list of [cn, free, global]) {
    for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].rank <= list[i].rank, 'tier not sorted by rank');
  }
  assert.equal(cn[0].id, 'zhipu', 'top domestic convenience should be zhipu');
  assert.ok(cn.some(p => p.id === 'modelscope'), 'ModelScope preset added');
  assert.ok(free.some(p => p.id === 'llm7'), 'LLM7 keyless preset added');
  assert.ok(free.some(p => p.id === 'deeplx'), 'DeepLX preset added');
  assert.ok(global.some(p => p.id === 'googlefree') && global.some(p => p.id === 'openai'));
  assert.equal(T.getPreset('llm7') && T.checkProviderConfig({ id: 'x', preset: 'llm7' }).ok, true, 'llm7 should work without apiKey');
});
test('default config normalization', () => {
  const cfg = T.normalizeConfig({ targetLang: 'xx-YY', pageMode: 'bad', providers: [] });
  assert.equal(cfg.targetLang, 'zh-CN');
  assert.equal(T.normalizeConfig({ targetLang: '' }).targetLang, '', 'empty targetLang means user cancelled selection');
  assert.equal(cfg.pageMode, 'bilingual');
  assert.ok(cfg.providers.length >= 1);
  assert.equal(cfg.activeProviderId, cfg.providers[0].id);
  // 悬浮球位置：新格式夹取范围；旧格式 {left, top} 自动迁移；非法格式清空
  assert.deepEqual(plain(T.normalizeConfig({ ballPos: { side: 'left', y: 2 } }).ballPos), { side: 'left', y: 1 });
  const legacy = T.normalizeConfig({ ballPos: { left: 5, top: 100 } }).ballPos;
  assert.equal(legacy.side, 'left');
  assert.ok(legacy.y > 0 && legacy.y < 1);
  assert.equal(T.normalizeConfig({ ballPos: { side: 'bad', y: 'x' } }).ballPos, null);
});
test('provider config check', () => {
  const ds = { id: 'x', preset: 'deepseek', name: 'DeepSeek', apiKey: '', baseUrl: '', model: '' };
  const r1 = T.checkProviderConfig(ds);
  assert.equal(r1.ok, false);
  assert.ok(r1.missing.indexOf('API Key') >= 0);
  const ds2 = { id: 'x', preset: 'deepseek', name: 'DeepSeek', apiKey: 'sk-xx', baseUrl: '', model: '' };
  assert.equal(T.checkProviderConfig(ds2).ok, true, 'baseUrl/model should fall back to preset defaults');
  const free = { id: 'f', preset: 'googlefree', name: 'google' };
  assert.equal(T.checkProviderConfig(free).ok, true);
});

console.log(`\n${passed} unit tests passed.`);