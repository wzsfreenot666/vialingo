# 参与贡献

感谢你愿意改进 ViaLingo！无论是新增翻译服务商、修 Bug、优化 UI 还是补文档，都非常欢迎。

## 开发环境

- Node.js ≥ 18（构建与单元测试）
- Python ≥ 3.9 + Playwright + Chromium（端到端测试，可选）

```bash
git clone https://github.com/wzsfreenot666/vialingo.git
cd vialingo
npm run build        # 生成 dist/vialingo.user.js
npm run test:unit    # 单元测试
python3 -m pip install playwright && python3 -m playwright install chromium   # 首次准备 e2e
npm run test:e2e     # 端到端测试（需本机有 chromium，可在 tests/e2e_test.py 顶部改 CHROMIUM 路径）
```

本地试用手动流程：把 `dist/vialingo.user.js` 导入 Tampermonkey，或直接用 Chrome 打开任意页面后在 DevTools Console 里执行脚本内容（脚本对 `document-idle` 之后注入有兼容）。

## 目录约定

- `src/*` 下的文件按文件名排序后原样拼接进 `dist/vialingo.user.js`，**不要**在单个文件里写 `import/export`，所有代码共享 IIFE 作用域
- 新增文件请使用数字前缀并插入到合适的顺序位置
- 只使用浏览器原生 API，不引入第三方运行时依赖，保持单文件产物
- 面向 Via 的内置用户脚本环境：不要假设存在 `GM_*` API；必须使用 `@grant none`
- 样式统一写进 `src/60-styles.js`，类名以 `vl-` 开头，UI 全部放在 Shadow DOM 里
- 页面翻译的跳过规则集中在 `src/50-page.js`，新增规则请同步补单元/e2e 断言

## 新增一个服务商

1. 在 `src/30-presets.js` 的 `PRESETS` 中加一项：

```js
{
  id: 'my-provider', adapter: 'my-adapter', group: 'mt', name: '我的翻译',
  tag: '机器翻译', defaults: { baseUrl: 'https://api.example.com' },
  fields: [
    field('apiKey', 'API Key', { type: 'password' }),
    field('baseUrl', '接口地址')
  ],
  note: '一句话说明与免费额度', docs: 'https://example.com/keys'
}
```

2. 若协议与已有适配器一致（如 OpenAI 兼容），直接复用 `adapter: 'openai'`，不需要写请求代码；否则在 `src/35-adapters.js` 的 `ADAPTERS` 中新增：

```js
myAdapter: {
  async translate(provider, texts, ctx) {
    // 拼接请求、鉴权、发送、解析
    // 返回与 texts 等长的数组，失败槽位返回 null
  }
}
```

3. 在 `docs/providers.md` 补充字段、申请地址与 CORS 情况
4. 在 `tests/unit_test.mjs` / `tests/e2e_test.py` 适当补充测试（如有新协议解析逻辑）
5. 运行 `npm test` 并确保全部通过

## 提交规范

- Commit message 推荐使用 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/)：`feat: ...`、`fix: ...`、`docs: ...`、`test: ...`、`refactor: ...`、`chore: ...`
- 一个 PR 尽量聚焦一件事，描述里说明改动点、测试方式与受影响的服务商/UI
- UI 改动请附上手机视口截图
- 不要提交包含真实 API Key 的配置、截图或日志

## 安全

- 不要在 Issue / PR 中贴出完整 API Key（可用 `sk-****` 代替）
- 发现安全问题请通过仓库的 Security Advisory 私下报告

## 行为准则

保持友善、尊重和建设性。我们欢迎不同经验水平的贡献者。