# 服务商预设清单（29 个）

所有预设都由 `src/30-presets.js` 定义（含 `tier / rank / badge` 分组排序元数据）、`src/35-adapters.js` 实现协议。在 ViaLingo 面板 → **引擎** → **+ 添加引擎** 中选择对应预设，填入字段后「测试连接」或保存后「测速」即可。

> **界面分组规则**：按个人使用便捷度排序，分为「推荐 · 国内直连（12）」「免费额度 / 免密钥 / 开源（8）」「海外服务（9，默认折叠）」。海外服务指国内直连通常不可用或需要特殊网络的服务，点击折叠条可展开。
>
> **关于 CORS**：Via 的用户脚本没有 `GM_xmlhttpRequest`，只能由页面直接 `XMLHttpRequest`。标为 ❌ 的服务商不返回跨域响应头，浏览器会拦截请求，请在 **设置 → 高级 → CORS 代理模板** 配置代理，或改用支持直连的同类服务。
> 实际可用性还会受网络环境、账号权限与官方策略变化影响，下表为 v0.2.1 发布时的参考情况；不确定时直接点「测速」看结果。

## 一、推荐 · 国内直连（12 个）

| 预设 ID | 名称 | 协议 / 默认地址 | 默认模型 | 需要的字段 | 申请地址 | 免费说明 | CORS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `zhipu` | 智谱 GLM | OpenAI 兼容 · `https://open.bigmodel.cn/api/paas/v4` | `glm-4-flash` | `apiKey` | https://open.bigmodel.cn/ | glm-4-flash 免费、响应快，适合网页翻译 | ✅ |
| `qwen` | 通义千问 Qwen | OpenAI 兼容 · `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-turbo` | `apiKey` | https://bailian.console.aliyun.com/ | 阿里云百炼新人赠送各模型免费额度，有效期与额度以控制台为准 | ✅ |
| `deepseek` | DeepSeek 深度求索 | OpenAI 兼容 · `https://api.deepseek.com/v1` | `deepseek-chat` | `apiKey` | https://platform.deepseek.com/api_keys | 无长期免费，但价格很低；国内直连、翻译质量好 | ✅ |
| `doubao` | 豆包 Doubao（火山方舟） | OpenAI 兼容 · `https://ark.cn-beijing.volces.com/api/v3` | 需填写模型 ID 或接入点 `ep-xxx` | `apiKey`、`model` | https://console.volcengine.com/ark | 火山方舟常有免费额度/活动，以控制台为准 | ✅ |
| `siliconflow` | 硅基流动 SiliconFlow | OpenAI 兼容 · `https://api.siliconflow.cn/v1` | `Qwen/Qwen2.5-7B-Instruct` | `apiKey` | https://cloud.siliconflow.cn/ | 聚合开源模型，部分小模型免费 | ✅ |
| `modelscope` | 魔搭社区 ModelScope | OpenAI 兼容 · `https://api-inference.modelscope.cn/v1` | `Qwen/Qwen3.8-Flash-Next` | `apiKey`（魔搭 Access Token） | https://modelscope.cn/my/myaccesstoken | 魔搭免费推理 API，有每日免费调用额度；国内直连，模型列表以魔搭为准 | ✅ |
| `spark` | 讯飞星火 Spark | OpenAI 兼容 · `https://spark-api-open.xf-yun.com/v1` | `generalv3.5` | `apiKey` | https://xinghuo.xfyun.cn/sparkapi | 部分档位有免费额度，以控制台为准 | ✅ |
| `hunyuan` | 腾讯混元 Hunyuan | OpenAI 兼容 · `https://api.hunyuan.cloud.tencent.com/v1` | `hunyuan-turbos-latest` | `apiKey` | https://cloud.tencent.com/product/hunyuan | 以腾讯云控制台为准 | ✅ |
| `moonshot` | Kimi / Moonshot | OpenAI 兼容 · `https://api.moonshot.cn/v1` | `moonshot-v1-8k` | `apiKey` | https://platform.moonshot.cn/ | 长文本理解好，适合长段落翻译 | ✅ |
| `ollama` | Ollama（本地模型） | OpenAI 兼容 · `http://localhost:11434/v1` | `qwen2.5` | `apiKey` 可留空 | https://ollama.com/ | 本机/局域网运行，完全免费；手机访问电脑请把 localhost 换成电脑 IP | 本机/局域网 |
| `lmstudio` | LM Studio（本地模型） | OpenAI 兼容 · `http://localhost:1234/v1` | `local-model` | `apiKey` 可留空 | https://lmstudio.ai/ | 本机/局域网运行，完全免费 | 本机/局域网 |
| `custom-openai` | 自定义 OpenAI 兼容接口 | OpenAI 兼容 · Base URL 自行填写 | 自行填写 | `baseUrl`、`model`、`apiKey`（可选） | — | 自建网关、One-API / New-API、中转站、本地服务等 | 取决于你的地址 |

## 二、免费额度 / 免密钥 / 开源（8 个）

| 预设 ID | 名称 | 协议 / 地址 | 需要的字段 | 免费额度参考 | 说明 | CORS |
| --- | --- | --- | --- | --- | --- | --- |
| `microsoft` | 微软翻译 Azure Translator | `POST https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&to=…` | `apiKey`、`region`（可空） | Azure 免费层每月 200 万字符 | Azure AI Translator；密钥在 Azure 门户创建 | ✅ |
| `deepl` | DeepL | `POST api-free.deepl.com/v2/translate`（`:fx` Key）或 `api.deepl.com` | `apiKey` | 免费版每月 50 万字符 | 免费版 Key 以 `:fx` 结尾时自动使用免费端点；浏览器直连通常被 CORS 拦截 | ❌ 需代理 |
| `llm7` | LLM7 免费大模型 | OpenAI 兼容 · `https://api.llm7.io/v1` | `apiKey` 可留空（免密钥）；可选填 Key 提高额度 | 匿名免费 Token 额度有限，用尽会 429，等待重置或换模型 | 免密钥、浏览器可直连的开源模型聚合服务；默认模型 `mistral-Nemo-Instruct-2407`（非推理型，适合翻译） | ✅ |
| `mymemory` | MyMemory | GET `https://api.mymemory.translated.net/get` | `email`（可选，提高额度） | 匿名约 5000 字符/天，填邮箱更多 | 免密钥；单次上限约 500 字节，脚本自动分段；共享 IP 很容易 429 限流 | ✅（易限流） |
| `baidu` | 百度翻译 | `POST https://fanyi-api.baidu.com/api/trans/vip/translate` | `appId`、`apiKey`（Secret Key） | 个人开发者每月有免费额度（以开放平台为准） | 国内服务，稳定；签名 `MD5(appId + q + salt + secret)` 本地计算；接口无 CORS 头 | ❌ 需代理 |
| `youdao` | 有道智云翻译 | `POST https://openapi.youdao.com/api` | `appKey`、`appSecret` | 有免费体验额度 | 文本翻译 API v3：`SHA256(appKey + truncate(q) + salt + curtime + appSecret)`，`signType=v3`；接口无 CORS 头 | ❌ 需代理 |
| `deeplx` | DeepLX（自建 / 公共实例） | `POST {baseUrl}/translate` | `baseUrl`、`token`（可选） | 免 API Key；取决于你的 DeepLX 实例 | 开源 DeepLX 项目；需自行部署或寻找可用公共实例，公共实例可能失效/限流；部分演示地址只返回提示而非翻译结果 | 取决于实例 |
| `libretranslate` | LibreTranslate | `POST {baseUrl}/translate` | `baseUrl`、`apiKey`（可选） | 自建免费；公共实例额度/收费政策不一 | 开源机器翻译；官方公共实例可能需要 API Key 或限流，建议填写自己的实例地址 | 取决于实例 |

## 三、海外服务（9 个，界面默认折叠）

| 预设 ID | 名称 | 协议 / 默认地址 | 默认模型 | 需要的字段 | 申请地址 | 说明 | CORS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `gemini` | Google Gemini | Google 原生 `generateContent` | `gemini-2.0-flash` | `apiKey` | https://aistudio.google.com/apikey | Google AI Studio 提供免费额度；国内直连通常需网络条件 | ✅（视网络） |
| `openrouter` | OpenRouter | OpenAI 兼容 · `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` | `apiKey` | https://openrouter.ai/keys | 一个 Key 调用几百个模型；可选带 `:free` 后缀的免费模型（限额以平台为准） | ✅（视网络） |
| `groq` | Groq | OpenAI 兼容 · `https://api.groq.com/openai/v1` | `llama-3.1-8b-instant` | `apiKey` | https://console.groq.com/ | 推理极快，有免费额度；海外服务 | ✅（视网络） |
| `mistral` | Mistral AI | OpenAI 兼容 · `https://api.mistral.ai/v1` | `mistral-small-latest` | `apiKey` | https://console.mistral.ai/ | 欧洲模型服务商，有免费额度；海外服务 | ✅（视网络） |
| `nvidia` | NVIDIA NIM | OpenAI 兼容 · `https://integrate.api.nvidia.com/v1` | `qwen/qwen4-35b-a3b` | `apiKey` | https://build.nvidia.com/ | 注册可领免费 API Key；实测该端点未返回跨域头，浏览器直连可能被 CORS 拦截，需要代理 | ❌ 通常需代理 |
| `openai` | OpenAI | OpenAI 兼容 · `https://api.openai.com/v1` | `gpt-4o-mini` | `apiKey` | https://platform.openai.com/api-keys | GPT 系列官方接口，翻译稳定；海外服务 | ✅（视网络） |
| `anthropic` | Anthropic Claude | Anthropic Messages API · `https://api.anthropic.com/v1/messages` | `claude-3-5-haiku-latest` | `apiKey` | https://console.anthropic.com/ | 带 `anthropic-dangerous-direct-browser-access: true` 头支持浏览器直连；海外服务 | ✅（视网络） |
| `xai` | xAI Grok | OpenAI 兼容 · `https://api.x.ai/v1` | `grok-2-latest` | `apiKey` | https://console.x.ai/ | Grok 系列；海外服务 | ✅（视网络） |
| `googlefree` | Google 翻译（免费接口） | GET `https://translate.googleapis.com/translate_a/single` | — | 无 | — | 免密钥、免注册的非官方接口；国内网络通常无法访问，稳定性不保证 | ❌ |

## 适配器一览（11 类）

`openai`（19 个预设复用）、`anthropic`、`gemini`、`deepl`、`microsoft`、`baidu`、`youdao`、`googlefree`、`mymemory`、`libre`、`deeplx`。

- OpenAI 兼容适配器会把待译文本按 `[0] … [1] …` 编号批量提交，并要求模型按编号逐行返回；解析缺项会自动单条重试，仍失败则回退原文
- MyMemory 适配器单条按 480 字节切分、逐条串行请求，语言对使用 `autodetect|<目标语言>` 由服务端自动检测源语言（原文已是目标语言时保留原文，不报错）；网页翻译时 `PageTranslator` 会自动把它的批次缩小到最多 3 段 / 450 字符，让进度条更快更新
- 每个引擎都可以在「引擎」页单独「测速」，或点「一键测速」并发检测所有已配置引擎（每个最多等待 12 秒）；结果会显示耗时、示例译文或具体错误（401/403/429、超时、CORS 网络失败等）

## 如何选择？

- **想免费、国内直连、质量比传统机翻好**：智谱 `glm-4-flash`、通义千问 `qwen-turbo`（新人免费额度）、魔搭社区 ModelScope（每日免费调用额度），或 DeepSeek（极便宜）
- **不想注册 Key、先试一下**：`LLM7`（免密钥，但免费额度有限，可能 429）或 `MyMemory`（免密钥，每日额度、容易 429）
- **想翻译更自然、能理解上下文**：DeepSeek / GLM / Claude Haiku / GPT-4o-mini，适合长段落和划词
- **专业长文、术语稳定**：DeepL / 微软翻译 / 有道 / 百度（百度、有道、DeepL 在 Via 里通常需要 CORS 代理）
- **完全离线 / 局域网**：Ollama + 本机模型，或自建 LibreTranslate / DeepLX
- **海外服务**（OpenAI、Gemini、Claude、Groq、OpenRouter、NVIDIA NIM）：先在预设选择器底部展开「海外服务」，并自备可访问的网络或代理

## CORS 代理模板

设置 → 高级 → CORS 代理模板，支持 `{url}` 占位符，脚本会把原始请求 URL 经过 `encodeURIComponent` 后替换进去。例如：

```
https://your-worker.example.com/?url={url}
```

代理需要转发请求方法、请求头与请求体并返回响应。也可以直接在自己的服务器上搭一个只允许目标服务域名的白名单转发，避免成为开放代理。

## 安全提醒

- 所有 Key 仅保存在本机浏览器 `localStorage`（键名 `vialingo.config.v1`），导出 JSON 时会包含 Key，请勿公开分享
- 公共电脑上用完请在 **设置 → 重置本地配置**
- 建议在 API 平台后台设置消费上限，防止脚本被滥用或异常循环消耗额度