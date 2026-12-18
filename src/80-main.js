/* ============================================================================
   * 80 - 启动入口
   * ========================================================================== */

  function bootstrapViaLingo() {
    try {
      if (window.__ViaLingo__ && window.__ViaLingo__.version) return;
      loadConfig();
      VLUI.init();
      SelectionWatcher.init();
      window.__ViaLingo__ = {
        version: SCRIPT_VERSION,
        getConfig: function () { return APP_CONFIG; },
        loadConfig: loadConfig,
        saveConfig: saveConfig,
        resetLocalConfig: resetLocalConfig,
        exportConfigText: exportConfigText,
        importConfigText: importConfigText,
        translateSingle: translateSingle,
        translateTextsWithProvider: translateTextsWithProvider,
        testProviderConnection: testProviderConnection,
        PageTranslator: PageTranslator,
        SelectionWatcher: SelectionWatcher,
        VLUI: VLUI,
        PRESETS: PRESETS,
        getPreset: getPreset,
        getPresetsByTier: getPresetsByTier,
        md5: md5,
        sha256: sha256,
        parseNumberedResponse: parseNumberedResponse,
        StorageLayer: StorageLayer,
        clearTranslationCache: clearTranslationCache
      };
      logWarn('已加载 v' + SCRIPT_VERSION);
    } catch (e) {
      logError('初始化失败：', e);
    }
  }

  (function () {
    // 只在顶层页面运行（Via 的脚本一般在主文档执行；这里再防御一下 iframe）
    try {
      if (window.top !== window.self) return;
    } catch (e) { return; }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootstrapViaLingo, { once: true });
    } else {
      bootstrapViaLingo();
    }
  })();

  // 单元测试钩子（仅当测试环境显式定义了全局函数时生效，不产生任何实际影响）
  try {
    if (typeof globalThis.__VIALINGO_TEST_HOOK__ === 'function') {
      globalThis.__VIALINGO_TEST_HOOK__({
        md5: md5, sha256: sha256, parseNumberedResponse: parseNumberedResponse,
        splitByBytes: splitByBytes, chunkTextList: chunkTextList, deepMerge: deepMerge,
        youdaoTruncate: youdaoTruncate, PRESETS: PRESETS, getPreset: getPreset, getPresetsByTier: getPresetsByTier,
        DEFAULT_CONFIG: createDefaultConfig(), normalizeConfig: normalizeConfig,
        checkProviderConfig: checkProviderConfig, detectLanguageSimple: detectLanguageSimple,
        myMemoryLangPair: myMemoryLangPair, isMyMemoryDistinctLangError: isMyMemoryDistinctLangError,
        getConnectionTestText: getConnectionTestText
      });
    }
  } catch (e) {}

})();