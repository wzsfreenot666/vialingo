<div align="center">

# ViaLingo · 译语

**给安卓 Via 浏览器用的第三方翻译增强脚本**

划词翻译 · 网页双语对照 / 全文翻译 · 29 个主流大模型与翻译 API 自由接入

[![version](https://img.shields.io/badge/version-0.2.1-6d5efc)](./CHANGELOG.md)
[![license](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![userscript](https://img.shields.io/badge/UserScript-Via%20%7C%20Tampermonkey%20%7C%20Violentmonkey-27ae60)](./dist/vialingo.user.js)
[![tests](https://img.shields.io/badge/tests-21%20unit%20%2B%2014%20e2e%20passed-brightgreen)](./tests)

[English README](./README_EN.md) · [接入服务商清单](./docs/providers.md) · [Via 安装图解](./docs/usage-via.md) · [架构说明](./docs/architecture.md)

</div>

---

## 这是什么？

Via 是一款极简的安卓浏览器，内置用户脚本支持，但自带翻译依赖的接口在国内经常不稳定，也没法用自己的 API。

**ViaLingo（译语）** 是一个约 172 KB 的纯前端 UserScript，不依赖任何服务器，注入后会在页面边缘加一个可拖动的贴边「译」字悬浮球（停靠时只露出约 2/3 个圆，直径 42px，尽量不挡正文）：

- **划词翻译**：长按选中文字 → 出现「译」气泡 → 点击后底部弹出结果抽屉，支持复制、朗读、重试
- **网页双语对照**：逐段翻译并在原文下方插入译文，不破坏页面排版；也可以切换为「替换原文」
- **引擎自由接**：内置 29 个预设，按个人使用便捷度分组排序——国内直连大模型（智谱 / 通义千问 / DeepSeek / 豆包 / 硅基流动 / 魔搭社区 / Kimi / 讯飞星火 / 混元 / Ollama…）、免费额度与免密钥接口（微软翻译 / DeepL / LLM7 / MyMemory / 百度 / 有道 / DeepLX / LibreTranslate）、0 键自定义 OpenAI 兼容；OpenAI / Gemini / Claude / Groq / OpenRouter / Google 免费接口等海外服务默认折叠
- **测速与诊断**：网页标签可直接「测速连通性」，引擎页有「一键测速」并发测试所有已配置引擎，显示耗时、示例译文或具体失败原因；网页翻译等待接口响应时每秒显示已等待秒数并提示 CORS / 限流可能
- **可视化设置面板**：底部抽屉式 UI，三标签页（网页 / 引擎 / 设置），添加引擎、测试连接、切换当前引擎全部点触完成
- **隐私安全**：没有后端，API Key 只保存在你自己的浏览器里；配置可一键导出 / 导入 JSON

> ⚠️ 本项目不是 Via 官方产品，与 Via 浏览器开发者无关。

## 界面截图

| 网页双语对照 | 划词翻译 |
| --- | --- |
| ![双语对照](https://aka.doubaocdn.com/s/bIn5n16gQ5) | ![划词翻译](https://aka.doubaocdn.com/s/XAgIJ7MnHa) |
| **主面板（网页标签）** | **引擎管理** |
| ![主面板](https://aka.doubaocdn.com/s/YBO2JjtDQz) | ![引擎管理](https://aka.doubaocdn.com/s/ZIuPyxgDOu) |
| **预设选择（国内 / 免费分组）** | **海外服务默认折叠，可展开** |
| ![预设选择](https://aka.doubaocdn.com/s/67WKWqAc6T) | ![海外折叠展开](https://aka.doubaocdn.com/s/StHPLfENVa) |
| **一键测速（耗时 / 失败原因）** | **当前引擎测速** |
| ![一键测速](https://aka.doubaocdn.com/s/cWC9tbEWKc) | ![当前引擎测速](https://aka.doubaocdn.com/s/8JLh6aii0N) |
| **取消选择目标语言** | **设置 / 导入导出** |
| ![取消目标语言](https://aka.doubaocdn.com/s/oBEC5jUokW) | ![设置](https://aka.doubaocdn.com/s/jUR3ATKgnV) |

## 快速开始（安卓 Via 浏览器）

1. 下载构建好的脚本：[`dist/vialingo.user.js`](./dist/vialingo.user.js)（或从 Releases 下载）
2. 打开 Via → 右下角菜单 **设置** → **通用** → **用户脚本**（部分版本在 设置 → 脚本 / 扩展）
3. 打开「用户脚本」开关 → 点击 **+** → 选择 **导入**，选中 `vialingo.user.js`；或选 **新建** 后把文件内容全部粘贴进去并保存
4. 随便打开一个网页，右下角出现紫色「译」字悬浮球即安装成功
5. 点悬浮球 → **引擎** → **+ 添加引擎** → 选一个服务商（比如 DeepSeek / 通义千问 / 智谱 GLM-4-Flash / 百度翻译）→ 填入你的 Key → **测试连接** → **保存**

更详细的图文步骤（含免费 API 推荐、常见问题）见 [docs/usage-via.md](./docs/usage-via.md)。

### 电脑端调试（可选）

同为 UserScript，也可以装到 **Tampermonkey / Violentmonkey** 里在电脑浏览器上使用或调试 —— 电脑端支持 `@grant none` 同样可运行。先写电脑端再导入手机 Via 是推荐的调试方式。

> **兼容说明**：Via 的用户脚本运行在页面上下文，不提供 `GM_xmlhttpRequest` / `GM_setValue` 等油猴特权 API。ViaLingo 因此采用 `@grant none`，请求直接走 `fetch`/XHR，配置存在 `localStorage`。这意味着：
> - 服务端必须允许浏览器跨域（CORS）；多数大模型 API 支持，少数（如百度、有道、DeepL）不支持，详见 [CORS 说明](#cors-与跨域代理)
> - `localStorage` 按域名隔离。ViaLingo 做了「首次加载从脚本顶部 `SOURCE_CONFIG` 读取默认配置」的兜底，并在设置页提供 **导出 / 导入 JSON**，换域名时也可以手动迁移配置

## 功能特性

| 功能 | 说明 |
| --- | --- |
| 悬浮球 | 缩小到 42px 并停靠屏幕左/右边缘，只露出约 2/3 个圆（可见 28px）；可上下拖动并自动吸边；点按打开面板，兼容触摸 / 鼠标 / click 多种事件路径 |
| 划词翻译 | 选中文字后显示「译」气泡，点击翻译，结果抽屉含复制 / 朗读 / 重试 / 检查设置 |
| 网页翻译 | 双语对照（在原文下插入译文）与替换原文两种模式，可中途取消，一键还原原文；目标语言下拉框紧凑显示，并支持选择「不选择目标语言」取消目标语言 |
| 等待反馈 | 翻译请求未返回时每秒刷新已等待秒数（按批更新进度），等待超过 8 秒给出网络 / CORS / 限流排查提示，不再像卡死 |
| 智能跳过 | 代码块 `pre/code`、`kbd/svg`、按钮、`.notranslate`、`translate="no"`、`aria-hidden`、可编辑区域、脚本样式等 |
| 去重与缓存 | 相同句子只请求一次；翻译结果按「引擎 + 语言 + 文本」缓存，减少 API 消耗 |
| 批量与重试 | 按字符数和条数分批提交；LLM 编号解析缺项会自动单条重试，失败回退原文；MyMemory 这类串行免费接口自动拆成小批（每次约 3 段），进度更快更新 |
| 29 个预设 | 国内直连 12 个 + 免费额度 / 免密钥 / 开源 8 个 + 海外折叠 9 个；还支持自定义 OpenAI 兼容中转站 |
| 连接测试 / 测速 | 每个引擎可单独「测速」，引擎页支持「一键测速」并发测试全部引擎；网页标签可直接测当前引擎；结果包含耗时、示例译文或具体报错 |
| 预设分组 | 按个人使用便捷度排序，国内直连和免费接口优先展示；国内直连通常不可用的海外服务折叠起来，点击展开 |
| 配置管理 | 多引擎切换、导出 / 导入 JSON、重置本地配置；支持深浅色主题跟随系统 |
| 隐私 | 无任何遥测或统计；Key 仅保存在本机 `localStorage`，不会随脚本分发 |

## 支持的翻译服务（29 个预设）

界面按「个人使用便捷度」分为三组，海外服务默认折叠：

| 分组 | 服务商（按便捷度排序） | 需要 Key | 说明 |
| --- | --- | --- | --- |
| 推荐 · 国内直连（12 个） | 智谱 GLM、通义千问 Qwen、DeepSeek、豆包（火山方舟）、硅基流动 SiliconFlow、魔搭社区 ModelScope、讯飞星火 Spark、腾讯混元 Hunyuan、Kimi / Moonshot、Ollama、LM Studio、自定义 OpenAI 兼容接口 | 多数需要；Ollama / LM Studio / 自定义可免 | 国内直连（本地模型除外）；GLM-4-Flash、Qwen 新人、ModelScope 等有免费额度 |
| 免费额度 / 免密钥 / 开源（8 个） | 微软翻译 Azure、DeepL、LLM7（免密钥）、MyMemory（免密钥）、百度翻译、有道智云、DeepLX（自建/公共实例，免密钥）、LibreTranslate（可自建） | 微软 / DeepL / 百度 / 有道需要；LLM7 / MyMemory / DeepLX 免密钥 | 免费额度以服务商最新政策为准；百度 / 有道 / DeepL 无 CORS 头需代理；公共免密钥实例可能限流或失效 |
| 海外服务（9 个，默认折叠） | Google Gemini、OpenRouter、Groq、Mistral、NVIDIA NIM、OpenAI、Anthropic Claude、xAI Grok、Google 翻译免费接口 | 除 Google 免费接口外均需 Key | 国内直连通常不可用，需网络条件 / 代理；展开后可按需添加 |

完整字段说明、申请地址、免费额度与备注见 **[docs/providers.md](./docs/providers.md)**。

### CORS 与跨域代理

当服务商不返回 `Access-Control-Allow-Origin` 时，浏览器会拦截请求，脚本会给出「网络请求失败 / CORS」提示。此时可以：

- 换用支持浏览器直连的服务商（推荐：DeepSeek、通义千问、智谱、硅基流动、微软翻译、OpenRouter 等）
- 或在 **设置 → 高级 → CORS 代理模板** 填入你自己的代理，例如 `https://your-proxy.example.com/?url={url}`（`{url}` 会被替换为编码后的目标地址）
- 或自建一个简单的转发服务 / 网关（如 One-API、New-API、Cloudflare Worker），然后使用「自定义 OpenAI 兼容接口」指向它

## 自己加一个服务商

1. 在 `src/30-presets.js` 的 `PRESETS` 中新增一项（指定 `adapter`、字段、默认值），并在 `PRESET_META` 里填 `tier`（`cn` / `free` / `global`）、`rank`（越小越靠前）与 `badge`
2. 如果复用已有协议（如 OpenAI 兼容、百度签名）无需写代码；否则在 `src/35-adapters.js` 的 `ADAPTERS` 中按 `translate(provider, texts, ctx) => Promise<(string|null)[]>` 接口实现适配器
3. 运行 `npm run build`，脚本按文件名顺序拼接 `src/*` 生成 `dist/vialingo.user.js`
4. 提交 PR，并同步更新 `docs/providers.md`

架构细节见 [docs/architecture.md](./docs/architecture.md)。

## 开发与测试

需要 Node.js ≥ 18；端到端测试需要 Python 3 + Playwright（Chromium）。

```bash
npm run build        # 拼接 src → dist/vialingo.user.js
npm run test:unit    # 21 个 Node 单元测试（签名、编号解析、分批、配置合并、预设排序、MyMemory 语言对等）
npm run test:e2e     # Playwright 端到端测试（本地 Mock OpenAI 接口 + 移动视口）
npm test             # 以上全部
```

端到端测试会启动 `tests/mock-server.mjs`（127.0.0.1:8765），在 390×844 移动视口里用真实浏览器走完：紧凑目标语言选择与取消选择 → 预设分组折叠与展开 → 添加自定义引擎 → 测试连接 → 一键测速 / 当前引擎测速 → 网页双语翻译 → 替换模式 → 还原 → 划词翻译 → 复制 → 刷新持久化 → 错误提示 → 悬浮球点按 / 拖拽 / 触摸兜底 / 长按，并生成 `docs/screenshots/` 下的截图。

## 目录结构

```
vialingo/
├── src/                  # 源码（按文件名前缀顺序拼接）
│   ├── 00-meta.txt       # UserScript 元数据头
│   ├── 10-util.js ~ 25-languages.js   # 工具、MD5/SHA256、HTTP、语言表
│   ├── 30-presets.js     # 29 个服务商预设（含分组 / 便捷度排序元数据）
│   ├── 35-adapters.js    # 11 类协议适配器
│   ├── 40-store.js       # 配置与存储层
│   ├── 45-translate.js   # 统一翻译调度、分批、缓存、重试
│   ├── 50-page.js        # 网页 DOM 翻译器
│   ├── 55-selection.js   # 划词监听
│   ├── 60-styles.js      # Shadow DOM 样式
│   ├── 70-ui.js          # 悬浮球 / 面板 / 抽屉
│   └── 80-main.js        # 启动入口与调试钩子
├── dist/vialingo.user.js # 构建产物（安装这个）
├── scripts/build.mjs     # 极简构建脚本
├── tests/                # 单元测试、Mock 服务器、Playwright 端到端测试
├── docs/                 # 截图、服务商清单、架构、Via 安装指南
└── .github/              # Issue / PR 模板
```

## 已知限制

- **Via 脚本环境没有 GM API**：依赖 `localStorage` 与 CORS；详见上文兼容说明
- **免费接口不保证稳定**：Google 免费接口属非官方接口，国内通常无法访问；MyMemory 共享 IP 容易 429 限流（v0.2.1 已改用服务端自动检测源语言，原文已是目标语言时自动保留原文，不再报 PLEASE SELECT TWO DISTINCT LANGUAGES）；LLM7 匿名免费额度有限（429 需等重置）；DeepLX / LibreTranslate 公共实例可能失效，建议自建；免费额度政策可能变化，以服务商控制台为准
- **整页翻译成本**：大模型按 token 计费，翻译整页长文会调用多次；脚本已用去重、缓存、分批缓解，建议在 API 平台设置用量上限
- **不是浏览器原生整页翻译**：复杂富文本页面的排版效果取决于原页面结构，个别行内元素会被拆成多个片段分别翻译
- **密钥以明文保存在本机**：请勿把带 Key 的导出配置或截图公开发布

## 参与贡献

欢迎 Issue / PR！请先阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)。新增服务商、修 Bug、改 UI、补文档都非常欢迎。

## 更新日志

见 [CHANGELOG.md](./CHANGELOG.md)。

## 开源协议

[MIT](./LICENSE) © 2026 ViaLingo Contributors