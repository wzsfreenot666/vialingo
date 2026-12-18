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