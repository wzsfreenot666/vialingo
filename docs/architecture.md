# 架构说明

ViaLingo 是一个**零依赖、单文件**的 UserScript：源码拆成多个按序号前缀命名的小文件，`scripts/build.mjs` 按文件名排序拼接、替换 `@@VERSION@@`，输出 `dist/vialingo.user.js`。全部代码包裹在一个 IIFE 里（`'use strict'`），不污染页面全局，仅暴露 `window.__ViaLingo__` 与 `window.VL_UI` 作为调试与测试钩子。

## 为什么是 `@grant none`？

安卓 Via 内置的用户脚本能力只提供最基础的元数据与注入，不实现 Tampermonkey 的 `GM_xmlhttpRequest` / `GM_setValue` 等特权 API，脚本运行在页面上下文。这意味着：

- 网络请求必须走页面自己的 `XMLHttpRequest`，受同源策略与 CORS 约束
- 配置存在当前域名的 `localStorage`
- 为避免配置按域名丢失，脚本顶部保留了 `SOURCE_CONFIG` 常量作为首访默认值兜底，并提供 JSON 导出/导入
- 同一份产物装进 Tampermonkey/Violentmonkey 也能直接运行（`@grant none`）

## 模块一览（`src/`）

| 文件 | 职责 |
| --- | --- |
| `00-meta.txt` | UserScript 元数据头（`@match *://*/*`、`@run-at document-idle`、`@grant none`、`@noframes`） |
| `01-source-config.js` | `SOURCE_CONFIG`：可选的源码内置默认配置 |
| `10-util.js` | 通用工具：DOM 创建、HTML 转义、ID 生成、深合并、防抖节流、字节长度、语言/字符判断、`parseNumberedResponse` 编号解析 |
| `15-crypto.js` | 纯 JS 的 MD5（百度签名）与同步 SHA-256（有道 v3 签名），无外部依赖 |
| `20-http.js` | `httpRequest()`：基于 `XMLHttpRequest` 的请求封装，支持超时、AbortSignal、`http.proxy` 模板（`{url}` 占位符）、统一错误对象（含 HTTP 状态码与响应体片段） |
| `25-languages.js` | 语言清单 `LANGUAGES` 与语言代码归一化 |
| `30-presets.js` | 29 个服务商预设 `PRESETS`（`id / adapter / group / name / tag / defaults / fields / note / docs`）与 `PRESET_META`（`tier: cn|free|global`、`rank` 便捷度排序、`badge`），提供 `getPresetTier()` / `getPresetsByTier()` |
| `35-adapters.js` | 协议适配器 `ADAPTERS`（11 类）：`openai`、`anthropic`、`gemini`、`deepl`、`microsoft`、`baidu`、`youdao`、`googlefree`、`mymemory`、`libre`、`deeplx` |
| `40-store.js` | `StorageLayer` 与 `normalizeConfig` / `deepMerge`：读写 `localStorage['vialingo.config.v1']`，字段校验与默认值合并，导入/导出 JSON |
| `45-translate.js` | 统一调度层：`translateTextsWithProvider`（去重 → 分批 → 适配器调用 → 缺项单条重试 → 失败回退原文 → 写缓存）、`translateSingle`、`testProviderConnection(provider, targetLang, {timeout})`（返回 `{ok, text, ms}` 或 `{ok:false, error, ms, code}`）、翻译缓存 |
| `50-page.js` | `PageTranslator`：收集可翻译文本块（TreeWalker 遍历文本节点）、双语插入 `.vl-bi` 或替换原文、分批调度与进度通知、取消、还原。状态含 `phase: idle|requesting|applying|error`、`batchIndex/batchCount`、`requestStartedAt/activeSeconds`、`providerName`，等待请求时每秒 `emit()` 刷新已等待秒数；MyMemory 自动缩小批次到最多 3 段 / 450 字符；提供 `clearError()` 供切换引擎或目标语言时清空旧错误 |
| `55-selection.js` | `SelectionWatcher`：监听 `selectionchange/pointerup/touchend`，延迟判定后通知 UI 显示/隐藏气泡 |
| `60-styles.js` | Shadow DOM 内全套样式（面板、悬浮球、气泡、结果抽屉、Toast、深色主题、移动端适配） |
| `70-ui.js` | `VLUI`：Shadow DOM 宿主的悬浮球、底部面板（网页 / 引擎 / 设置三标签）、引擎表单与分组预设选择（国内直连 / 免费额度 / 海外折叠，支持展开收起）、单个/一键/当前引擎测速与结果格式化、紧凑目标语言下拉（含「不选择目标语言」空选项）、文本导入导出、结果抽屉、Toast、ESC 与遮罩关闭 |
| `80-main.js` | 启动入口：读取配置、初始化 UI、注册划词监听、暴露调试接口与测试钩子 |

## 数据流

```
划词:  selectionchange → SelectionWatcher → VLUI.showSelectionBubble
          → 点气泡 → VLUI.translateSelection → translateSingle(activeProvider, text)
          → httpRequest → ADAPTERS[adapter].translate() → 结果抽屉

整页:  点「翻译此页」→ PageTranslator.start(mode)
          → 收集文本节点（跳过代码/按钮/.notranslate/aria-hidden/可编辑区…）
          → 去重 + 缓存命中过滤 + 按 batchChars/batchItems 分批（MyMemory 最多 3 条 / 450 字符）
          → translateTextsWithProvider() → Adapter
          → 请求期间每秒刷新「正在等待第 x / y 批响应（已等待 N 秒）」
          → 逐条插入 <span class="vl-bi"> 或替换原文
          → 每批返回后更新进度条 → 完成/取消/还原

测速:  引擎页「一键测速」→ Promise.all 并发 testProviderConnection(provider, targetLang, {timeout: 12000})
          → 每个卡片显示 正在测速 / ✓ 可用 · 耗时 · 示例译文 / ✗ 不可用 · 耗时 · 错误
      网页页「测速连通性」→ testProviderConnection(activeProvider, targetLang, {timeout: 15000})
```

### 适配器接口

```js
ADAPTERS[adapterName].translate(provider, texts, ctx) => Promise<Array<string | null>>
```

- `provider` 是该引擎的完整配置（`apiKey`、`baseUrl`、`model`、`appId`、`region` 等）
- `texts` 是一批字符串（单条或编号批量）
- `ctx` 提供 `targetLang`、`sourceLang`、`http` 等上下文
- 返回与 `texts` 等长的数组；某个槽位失败可返回 `null`，外层调度器会对失败的槽位逐条单独重试，仍失败则回退原文并在最终状态里记录错误
- 适配器内部负责：拼接请求、鉴权/签名（OpenAI Bearer、Anthropic `x-api-key` + `anthropic-version` + `anthropic-dangerous-direct-browser-access`、Gemini `?key=`、DeepL 按 `:fx` 选免费端点、微软 `Ocp-Apim-Subscription-Key/Region`、百度 MD5、有道 v3 SHA256、Google 免费接口解析嵌套数组、MyMemory 500 字节分段、使用 `autodetect|<目标语言>` 交由服务端检测源语言、识别 `PLEASE SELECT TWO DISTINCT LANGUAGES` 并原样保留该段（双语模式不再重复插入）、对 429 返回中文额度提示、LibreTranslate JSON、DeepLX JSON 与可选 Bearer token）

### 大模型编号批量解析 `parseNumberedResponse`

Prompt 要求模型把多条文本按 `[1] 文本` 的格式逐行编号返回。解析器需要兼容：

- 直接换行、空行、Markdown 代码块包裹
- Markdown 加粗的编号如 `**[1]**`
- 单条翻译时模型输出「译文：……」前缀
- 缺少编号或编号数量不足时返回 `null` 的槽位，交给外层单条重试

### 网页文本节点收集与回填

- 使用 `TreeWalker(SHOW_TEXT)` 遍历，忽略只含空白/标点的节点；纯数字、代码上下文跳过
- 跳过标签：`SCRIPT/STYLE/NOSCRIPT/IFRAME/TEXTAREA/INPUT/SELECT/OPTION/CODE/PRE/KBD/SAMP/VAR/SVG/CANVAS/AUDIO/VIDEO/BUTTON` 等
- 跳过属性：`translate="no"`、`aria-hidden="true"`、`contenteditable`、类名含 `notranslate`、`.vl-bi`、`#vialingo-root`、带 `vl-` 前缀的内部元素
- **双语模式**：每段文本节点前插入/后追加 `<span class="vl-bi">译文</span>`；若父节点是块级容器则给译文加 `vl-bi-block` 以另起一行；不修改原文节点，可完全移除 `.vl-bi` 还原
- **替换模式**：把文本节点的 `nodeValue` 替换为译文，并把原文与节点引用记录在内部 Map 中，`restore()` 时恢复
- 去重：同一段文本只请求一次，回填时对多个相同文本节点复用同一译文
- 进度：`getState()` 返回 `{status: idle|translating|done, total, done, percent, cancelled, lastError, mode, phase, batchIndex, batchCount, activeSeconds, providerName}`，订阅者（面板进度条）可实时刷新；等待接口返回时会每秒刷新已等待秒数，等待 ≥8 秒在界面提示可能的网络 / CORS / 限流问题

## 配置结构（`vialingo.config.v1`）

```jsonc
{
  "version": 1,
  "activeProviderId": "builtin-mymemory",
  "targetLang": "zh-CN",              // 见 src/25-languages.js；v0.2.0 起允许 ""（不选择目标语言，此时禁止翻译并给出提示）
  "pageMode": "bilingual",            // "bilingual" | "replace"
  "selectionEnabled": true,
  "ballEnabled": true,
  "ballPos": { "side": "right", "y": 0.68 }, // 停靠边 left/right 与纵向比例 0~1（旧版 {left, top} 自动迁移）
  "theme": "auto",                    // "auto" | "light" | "dark"
  "http": { "proxy": "", "timeout": 90000 },
  "advanced": { "batchChars": 1500, "batchItems": 40, "cacheEnabled": true },
  "providers": [
    {
      "id": "p_xxx",                  // 内置引擎为 builtin-xxx
      "preset": "custom-openai",      // 对应 PRESETS[].id
      "name": "自定义名称",
      "apiKey": "…", "baseUrl": "…", "model": "…",
      // 其余字段随预设变化：appId / appSecret / region / email …
    }
  ]
}
```

`normalizeConfig()` 会对缺省字段补默认值、过滤非法引擎；导入 JSON 时同样走归一化，避免坏配置导致脚本崩溃。

## UI 结构

- 宿主元素：`<div id="vialingo-root">`，挂载 **open Shadow DOM**，避免页面 CSS 影响脚本 UI，也防止脚本样式污染页面
- `.vl-ball`：42px 圆形悬浮球，停靠屏幕左/右边缘时向屏幕外隐藏 14px，可见宽度 28px（约 2/3 个圆），内部文字随停靠边向内偏移 7px；`::before` 伪元素扩大触控热区
  - 交互同时支持三条路径并去重：**原生 `click` 是点按打开面板的主入口**（此时面板/遮罩尚未出现，不会产生幽灵点击关闭面板）；`touchstart/touchmove/touchend`（安卓 Via/WebView 主路径）与 `pointerdown/pointermove/pointerup`（鼠标）只负责拖动换边
  - 点按结束（未超过 14px 阈值）后若 280ms 内没有收到 `click`，由兜底计时器调用 `doBallTap('touch-fallback')` 打开面板；所有入口用 `lastBallHandledAt` 去重（新触摸手势开始时清零）
  - 点按容错阈值 14px：按下到抬起位移 ≤14px 视为点按；超过阈值进入拖动，松手后按水平位置吸附到最近的左/右边缘，保存 `ballPos: { side, y }`，并抑制随后 600ms 的 click
  - 备用入口：按住 650ms 未移动时由长按计时器调用 `doBallTap('longpress')` 打开面板
  - 拖动途中 `pointercancel/touchcancel` 会取消手势并回到原停靠位置
  - `openPanel()` 同步写内联 `transform`（含 `-webkit-transform`）兜底，并记录 `panelOpenedAt`；遮罩在面板打开 450ms 内忽略点击，防止幽灵点击瞬间关面板；`renderPanel()` 用 try/catch 包裹，异常时在面板内显示错误文本
- `.vl-panel`：底部抽屉式面板，移动端带圆角与安全区留白；三个 `.vl-tab`：网页 / 引擎 / 设置；`renderPanel()` 按当前 tab 重绘
- `.vl-sheet`：划词结果抽屉，包含原文、译文、引擎标签、复制 / 朗读 / 重试 / 关闭按钮
- `.vl-bubble`：划词气泡（带 `.vl-show` 才显示）
- `.vl-toast`：短暂提示（保存成功、已复制等）
- 所有 UI 内事件在 `#vialingo-root` 的 app 层 `stopPropagation`，不影响页面监听；`Esc` 关闭面板/抽屉
- 主题跟随 `prefers-color-scheme` 与 `config.theme`

## 测试体系

- `tests/unit_test.mjs`：21 项 Node `vm` 沙箱单测：MD5/SHA-256 已知向量、签名格式、`parseNumberedResponse`、`splitByBytes`、`chunkTextList`、`normalizeConfig`（含空 `targetLang`）、预设分组与排序（29 个、`tier/rank/badge` 完整、`cn[0]==='zhipu'`、含 modelscope/llm7/deeplx）、LLM7 免 Key 校验、`checkProviderConfig`、`detectLanguageSimple`、`youdaoTruncate`、MyMemory `autodetect` 语言对/同语言短路/英文报错识别、测速测试句随目标语言切换等
- `tests/mock-server.mjs`：本地 HTTP Mock，127.0.0.1:8765，提供 `/test.html` 测试页面与 `/v1/chat/completions`（按 `[n] text` 回显 `[n] 【译】text`；`mock-error` 模型返回 401），带 CORS 头与 `/__stats` `/__reset` 统计
- `tests/e2e_test.py`：Playwright + Chromium headless，390×844 移动视口注入脚本，覆盖紧凑目标语言与取消选择、预设三组折叠/展开、单个与一键测速、当前引擎测速、网页双语/替换/还原、划词、复制、持久化、错误提示以及悬浮球点按/拖拽/触摸兜底/长按，并生成截图到 `docs/screenshots/`

## 打包与发布

`npm run build` → `node --check dist/vialingo.user.js` 语法检查 → 运行 21 项单测与 Playwright e2e → 打 tag（当前 `v0.2.1`）发布 GitHub Release，附带 `dist/vialingo.user.js`。脚本头部的 `@namespace`、`@homepageURL`、`@supportURL` 指向仓库地址。