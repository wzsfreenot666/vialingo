(function () {
  'use strict';

  const SCRIPT_VERSION = '@@VERSION@@';

  /* ============================================================================
   * ★★★ 源码配置区（SOURCE_CONFIG）★★★
   * ----------------------------------------------------------------------------
   * Via 浏览器没有 GM_setValue，localStorage 又受同源策略限制（换个网站配置就没了），
   * 所以把引擎 / 密钥直接写在这里，就能在所有网站上全局生效。
   *
   * 两种改法（任选其一）：
   *   1. 直接照下面的例子，往 providers 数组里加一项；
   *   2. 打开脚本设置 → “设置 → 导出配置”，把导出的 JSON 粘到下面（替换整个对象）。
   *
   * 配置优先级：本域名的面板保存值  >  本源码配置区  >  内置默认值
   * （如在面板里改过东西又想恢复成这里的配置：设置 → “重置本域名设置”）
   *
   * ⚠ 提醒：写进源码的 API Key 会跟着脚本文件一起公开，分享脚本前记得删掉密钥！
   * ========================================================================== */
  const SOURCE_CONFIG = {
    // 默认使用的引擎 id（留空则用内置免费引擎）
    activeProviderId: '',

    // 目标语言：zh-CN 简体中文 | zh-TW 繁体中文 | en 英语 | ja 日语 | ko 韩语 ...
    targetLang: 'zh-CN',

    // 网页翻译模式：'bilingual' 双语对照 | 'replace' 替换原文
    pageMode: 'bilingual',

    // 在这里预置你的 API 引擎（示例，取消注释并填入你自己的密钥即可）：
    // providers: [
    //   { id: 'my-deepseek', preset: 'deepseek', name: 'DeepSeek', apiKey: 'sk-xxxxxxxx', model: 'deepseek-chat' },
    //   { id: 'my-qwen',     preset: 'qwen',     name: '通义千问',   apiKey: 'sk-xxxxxxxx', model: 'qwen-turbo' },
    //   { id: 'my-baidu',    preset: 'baidu',    name: '百度翻译',   appId: '2024xxxx', apiKey: 'xxxxxxxx' },
    //   { id: 'my-openai',   preset: 'openai',   name: 'OpenAI',     apiKey: 'sk-xxxxxxxx', model: 'gpt-4o-mini' }
    // ],
    providers: [],
  };