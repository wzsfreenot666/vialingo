# ViaLingo · Translator for Via Browser

**A third-party translation userscript for the Android Via browser**

Selection translation · Bilingual / full-page translation · 29 pluggable LLM & machine-translation APIs

[![version](https://img.shields.io/badge/version-0.2.1-6d5efc)](./CHANGELOG.md)
[![license](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)

[中文 README](./README.md) · [Providers](./docs/providers.md) · [Architecture](./docs/architecture.md)

## What is it?

**ViaLingo** is a ~172 KB pure-front-end UserScript (`@grant none`) that works in the Android **Via** browser's built-in userscript environment, and also in Tampermonkey / Violentmonkey on desktop. It adds a small draggable handle docked to the screen edge (42px circle, only ~2/3 visible while idle), tap to open the panel:

- **Selection translation** — long-press to select text, tap the "译" bubble, read the result in a bottom sheet (copy / speak / retry)
- **Bilingual page translation** — translates paragraphs in place and inserts the translation right below each paragraph; or switch to *Replace original*
- **29 built-in providers, ranked and grouped** — 12 domestic/recommended (Zhipu GLM, Qwen, DeepSeek, Doubao, SiliconFlow, ModelScope, Spark, Hunyuan, Kimi, Ollama, LM Studio, custom OpenAI-compatible), 8 free-quota / keyless / open-source (Microsoft Translator, DeepL, LLM7 keyless, MyMemory keyless, Baidu, Youdao, DeepLX self-hosted/public, LibreTranslate), and 9 overseas providers folded by default (Gemini, OpenRouter, Groq, Mistral, NVIDIA NIM, OpenAI, Anthropic Claude, xAI, Google free endpoint)
- **Speed test & diagnostics** — per-provider speed test, one-click concurrent test of all configured providers, and a current-engine connectivity test on the Page tab; shows latency, sample translation, or the concrete failure reason. Long page-translation waits show elapsed seconds with CORS / rate-limit hints
- **Compact target language selector** — smaller dropdown with a “do not select a target language” cancel option; translation is paused with a clear hint when no target language is selected
- **Full UI** — bottom-sheet panel with Page / Providers / Settings tabs, connection test, export & import JSON config
- **Private by design** — no backend, no analytics; API keys stay in your browser's `localStorage`

## Quick start (Android Via)

1. Download [`dist/vialingo.user.js`](./dist/vialingo.user.js)
2. Via → Menu → **Settings** → **General** → **Userscripts** → enable → **+** → **Import** (or **New** and paste the whole file)
3. Open any web page — the purple "译" floating button appears at the bottom-right
4. Tap it → **引擎 (Providers)** → **+ 添加引擎** → pick a provider (e.g. DeepSeek, Qwen, GLM-4-Flash, Baidu Translate) → paste your key → **测试连接** → **保存**

> Via runs userscripts in the page context without `GM_xmlhttpRequest` / `GM_setValue`. ViaLingo therefore uses plain `fetch`/XHR and `localStorage`. Providers must send CORS headers; most LLM APIs do, while Baidu / Youdao / DeepL do not (use the optional CORS proxy template in Settings → Advanced, or point the "custom OpenAI-compatible" preset at your own gateway). Because `localStorage` is per-origin, a `SOURCE_CONFIG` block at the top of the script and JSON export/import are provided as fallbacks.

## Development

```bash
npm run build        # concatenate src → dist/vialingo.user.js
npm run test:unit    # 18 Node unit tests
npm run test:e2e     # Playwright E2E against a local mock OpenAI server
npm test
```

See [docs/architecture.md](./docs/architecture.md) and [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[MIT](./LICENSE) © 2026 ViaLingo Contributors