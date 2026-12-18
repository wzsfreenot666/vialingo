# 更新日志

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [0.2.1] - 2026-12-19

修复真机反馈的 MyMemory `PLEASE SELECT TWO DISTINCT LANGUAGES` 报错，并增强测速有效性判断。

### 修复

- **MyMemory 语言对改用服务端自动检测**：不再用本地简易语种识别固定源语言，统一传 `langpair=autodetect|<目标语言>`。旧版把任何带拉丁字母的文本识别为 `en`（法语/德语/西班牙语等会翻错），只要文本里出现一个汉字就识别为 `zh-CN`；目标语言也是中文时会请求 `zh-CN|zh-CN`，MyMemory 返回 `PLEASE SELECT TWO DISTINCT LANGUAGES`，整批翻译报错
- **同语言 / 已翻译文本优雅回退**：当 MyMemory 响应（`responseDetails` 或 `translatedText`）包含 `PLEASE SELECT TWO DISTINCT LANGUAGES` 时，按“原文已是目标语言”处理，原样保留该段，不再抛错，也不把英文报错当成译文；调用方明确指定源语言且与目标语言相同时直接跳过请求
- **双语模式不重复插入原文**：当某段译文与原文一致（例如该段本来就是目标语言）时，双语对照不再在下方重复插入一段相同文字
- **测速 / 连接测试更可靠**：
  - 目标语言为英语时，测试句自动改用中文「你好，世界！这是 ViaLingo 的连接测试。」，避免英文测英文触发同语言限制，同时真正验证翻译链路
  - 如果接口返回空或原样返回未翻译的测试句，判为失败并提示「接口返回了原文（未翻译）」，不再误报可用

### 测试

- 单元测试增至 21 项：新增 `myMemoryLangPair`（`autodetect|目标语言`、同语言返回 null）、`isMyMemoryDistinctLangError`、`getConnectionTestText`（英语目标返回中文测试句）
- 端到端测试新增 1c：通过路由拦截模拟 MyMemory，验证目标为英语时请求 `autodetect|en` 且测速成功、中文→中文收到 distinct-language 响应时原样回退且不变成英文报错、英文→中文正常、明确同语言时不发请求
- 重新构建并在真实网络下跑通一键测速（MyMemory 成功返回中文译文，Google 免费接口因 CORS 失败），`21` 项单元测试与全部 e2e 通过

## [0.2.0] - 2026-12-18

界面与引擎管理改进：目标语言可取消、预设分组折叠并支持测速、等待反馈更清晰、补充更多免费接口。

### 新增

- **引擎预设分组与便捷度排序**：29 个预设按 `tier` 分为「推荐 · 国内直连（12）」「免费额度 / 免密钥 / 开源（8）」「海外服务（9，默认折叠）」，组内按 `rank` 排序；预设选择器底部提供折叠条，可展开/收起海外服务
- **连通性测速**：
  - 引擎页每个引擎卡片提供「测速」（最多 15 秒），显示耗时、示例译文或具体错误
  - 引擎页右上角「一键测速」并发测试所有已保存引擎（每个最多 12 秒），结束时提示可用数量
  - 网页标签「当前引擎」卡片提供「测速连通性」按钮，直接测试当前引擎
- **更清晰的等待反馈与诊断**：`PageTranslator` 记录 `phase / batchIndex / batchCount / requestStartedAt / activeSeconds`，请求期间每秒显示「正在等待第 x / y 批响应（已等待 N 秒；进度每批返回后更新一次）」，等待 ≥8 秒提示可能网络不可达 / CORS / 限流；MyMemory 自动缩小批次到最多 3 段 / 450 字符，进度更新更快
- **新增免费/低门槛预设**（25 → 29 个）：
  - **魔搭社区 ModelScope**（国内直连，OpenAI 兼容，默认为 `Qwen/Qwen3.8-Flash-Next`，需魔搭 Access Token，每日免费调用额度以平台为准）
  - **LLM7**（免密钥 OpenAI 兼容大模型聚合服务，默认 `mistral-Nemo-Instruct-2407`；匿名免费 Token 额度有限，用尽会 429）
  - **DeepLX**（新增 `deeplx` 适配器，自建/公共实例，需填写实例地址，可选 token；公共实例可能失效）
  - **NVIDIA NIM**（归入海外折叠组；实测端点无跨域响应头，浏览器直连可能被 CORS 拦截，需代理）

### 改进

- **目标语言下拉框更紧凑**：宽度自适应，只显示中文短标签（如「简体中文」「英语」），高度约 30px，与「翻译为」标签同一行
- **支持取消选择目标语言**：下拉框新增 `不选择目标语言` 空选项；选中后副标题显示「未选择目标语言……」、禁用「翻译此页」按钮并给出提示，翻译入口会返回明确的配置错误；重选语言后恢复并清空旧错误
- **错误信息更友好**：MyMemory 429 映射为「今日免费额度已用完（HTTP 429，共享 IP 更容易触发；可填邮箱或换引擎）」；测速错误统一折叠空白并截断到 160 字；隐藏重复的引擎 meta 显示
- `VLUI.getState()` 新增 `overseasOpen / testingAll`，`window.__ViaLingo__` 导出 `getPresetsByTier()`、`PRESET_META` 相关辅助

### 测试

- 单元测试扩展为 18 项：预设 ≥29、`tier/rank/badge` 完整、三组按 `rank` 排序、`cn[0] === 'zhipu'`、包含 modelscope/llm7/deeplx、LLM7 免 Key 校验、空 `targetLang` 归一化等
- 端到端测试新增：紧凑目标语言下拉与取消选择流程（含禁用按钮/提示/恢复/旧错误清空）、预设选择器默认 20 项与展开 29 项断言、一键测速（Mock 可用并显示 7ms 译文、MyMemory 429 中文提示、Google 免费接口 CORS 失败）、网页标签当前引擎测速，并生成 `07-preset-overseas-open.png`、`08-speed-test.png`、`09-page-speed-test.png`、`10-target-lang-empty.png`
- 更新文档、README（中英）、`docs/providers.md`（三组 29 个预设、字段、免费额度、CORS 说明）、`docs/architecture.md`、`docs/usage-via.md`（新增测速与进度不跳 FAQ）

## [0.1.2] - 2026-12-18

继续修复真机上「点悬浮球有缩放动效但界面不弹出」的问题。

### 修复

- **改为「原生 click 为主、触摸兜底计时器为辅」的点按模型**：
  - 普通点按不再在 `touchend/pointerup` 里抢先打开面板，而是让浏览器原生 `click` 触发打开（此时面板/遮罩尚未出现，避免同一次点按的幽灵点击落在刚出现的遮罩上把面板瞬间关掉）
  - 点按结束时若 280ms 内没有收到 `click`（极老 WebView、或页面拦截了 click），由触摸兜底计时器打开面板
  - 触摸与 Pointer 事件只负责拖动换边；拖动结束抑制后续 click 600ms，避免拖完误开面板
- **面板打开兜底**：`openPanel()` 同步写入内联 `transform: translate(-50%, 0)`（兼容旧 WebKit 前缀），避免个别 WebView 上 class 切换后过渡/变换不生效导致面板停在屏幕外；`renderPanel()` 加 try/catch，渲染异常时在面板内显示错误而不是静默失败
- **遮罩防误关**：面板打开后 450ms 内的遮罩点击会被忽略，防止同一手势的幽灵点击立刻关闭面板
- **备用入口**：按住悬浮球约 650ms 也会打开面板（长按后松手不会又把面板关掉）
- 新增调试日志：每次成功点按会在控制台输出 `[ViaLingo] 悬浮球点按（click / touch-fallback / longpress）`

### 测试

- 端到端测试新增「不触发 click 的纯触摸事件 → 280ms 兜底打开面板」与「长按 650ms 打开面板、松手后保持打开」断言，全部通过

## [0.1.1] - 2026-12-18

真机反馈修复与悬浮球改版。

### 修复

- **修复安卓 Via 上点「译」悬浮球无反应**：
  - 触摸操作优先走 `touchstart / touchmove / touchend`，鼠标/无 TouchEvent 环境走 `pointer*`，并保留 `click` 兜底；三条路径通过时间戳去重，避免双触发
  - 点按容错阈值由 6px 提高到 14px，手指轻微抖动不再被误判为拖动
  - 不再在按下时 `preventDefault()` 阻断兼容 click，修复极端 WebView 下事件丢失后完全无响应的问题
- 修复悬浮球长按/拖动时位置保存格式与旧配置不兼容的问题（旧版 `{left, top}` 自动迁移为 `{side, y}`）

### 改进

- **悬浮球缩小并停靠屏幕边缘**：直径由 48px 减到 42px，图标字号由 19px 减到 15px；默认停靠右侧，只露出约 2/3 个圆（可见宽 28px），不再挡住正文
- 悬浮球可上下拖动并自动吸附到最近的左/右边缘，位置按边 + 纵向比例保存，旋转屏幕后仍保持贴边；触控热区通过伪元素向屏幕内扩大，贴边时也容易点中
- 点按贴边球仍会直接打开完整面板（网页 / 引擎 / 设置三个标签页）
- 端到端测试补充：贴边几何校验、纯 click 兜底打开面板、真实触摸点按打开面板、8px 抖动仍判定为点按、拖动吸附左边缘并保存位置

## [0.1.0] - 2026-12-18

首个公开版本。

### 新增

- **划词翻译**：长按选中文字后出现「译」气泡，点击后在底部结果抽屉中显示译文，支持复制、朗读、重试
- **网页翻译**：`PageTranslator` 支持 **双语对照**（段落下方插入译文）与 **替换原文** 两种模式，可取消、可一键还原；自动跳过代码块、按钮、`.notranslate`、`translate="no"`、`aria-hidden`、可编辑区域等；相同文本自动去重并缓存
- **25 个服务商预设**：
  - OpenAI 兼容（16 个）：OpenAI、DeepSeek、通义千问 Qwen、豆包（火山方舟）、智谱 GLM、Kimi / Moonshot、硅基流动、Groq、OpenRouter、Mistral AI、xAI Grok、腾讯混元、讯飞星火、Ollama、LM Studio、自定义 OpenAI 兼容接口
  - 大模型原生协议（2 个）：Google Gemini、Anthropic Claude
  - 专业机器翻译（4 个）：DeepL、微软 Azure Translator、百度翻译、有道智云
  - 免密钥 / 开源（3 个）：Google 翻译免费接口、MyMemory、LibreTranslate
- **10 类协议适配器**：`openai`、`anthropic`、`gemini`、`deepl`、`microsoft`、`baidu`、`youdao`、`googlefree`、`mymemory`、`libre`；内置纯 JS 的 MD5 与 SHA-256 实现用于百度 / 有道签名
- **完整 UI**：可拖动「译」悬浮球、底部三标签面板（网页 / 引擎 / 设置）、预设选择器、引擎添加/编辑/删除/设为当前/测试连接、进度条、Toast 提示、深色模式跟随系统、移动端触控适配
- **配置管理**：`localStorage` 持久化、JSON 导出/导入、重置本地配置、`SOURCE_CONFIG` 源码级默认配置兜底
- **高级设置**：CORS 代理模板（`{url}` 占位符）、请求超时、分批字符数/条数、翻译缓存开关
- **测试与文档**：17 个 Node 单元测试、Playwright 端到端测试（本地 Mock OpenAI 服务器，390×844 移动视口）、README / README_EN / docs（服务商清单、Via 安装指南、架构说明）与界面截图

### 已知限制

- 安卓 Via 的用户脚本环境不提供 `GM_xmlhttpRequest` / `GM_setValue`，脚本使用 `@grant none` 运行在页面上下文；受 CORS 与同源 `localStorage` 限制
- 百度、有道、DeepL、Google 免费接口不支持浏览器跨域，需要自行配置 CORS 代理或自建转发
- 大模型整页翻译按 token 计费，建议在服务商后台设置用量上限
- 复杂富文本页面中，行内标签较多的段落会被拆分为多个片段分别翻译