/* ============================================================================
   * 25 - 语言表
   * 统一语言代码（脚本内部 & 用户选择）→ 各家 API 的代码在各适配器里做映射
   * ========================================================================== */

  const LANGUAGES = [
    { code: 'zh-CN', label: '简体中文', native: '简体中文', en: 'Simplified Chinese' },
    { code: 'zh-TW', label: '繁體中文', native: '繁體中文', en: 'Traditional Chinese' },
    { code: 'en', label: '英语', native: 'English', en: 'English' },
    { code: 'ja', label: '日语', native: '日本語', en: 'Japanese' },
    { code: 'ko', label: '韩语', native: '한국어', en: 'Korean' },
    { code: 'fr', label: '法语', native: 'Français', en: 'French' },
    { code: 'de', label: '德语', native: 'Deutsch', en: 'German' },
    { code: 'es', label: '西班牙语', native: 'Español', en: 'Spanish' },
    { code: 'ru', label: '俄语', native: 'Русский', en: 'Russian' },
    { code: 'pt', label: '葡萄牙语', native: 'Português', en: 'Portuguese' },
    { code: 'it', label: '意大利语', native: 'Italiano', en: 'Italian' },
    { code: 'ar', label: '阿拉伯语', native: 'العربية', en: 'Arabic' },
    { code: 'th', label: '泰语', native: 'ไทย', en: 'Thai' },
    { code: 'vi', label: '越南语', native: 'Tiếng Việt', en: 'Vietnamese' },
    { code: 'id', label: '印尼语', native: 'Bahasa Indonesia', en: 'Indonesian' },
    { code: 'tr', label: '土耳其语', native: 'Türkçe', en: 'Turkish' },
    { code: 'nl', label: '荷兰语', native: 'Nederlands', en: 'Dutch' },
    { code: 'pl', label: '波兰语', native: 'Polski', en: 'Polish' },
    { code: 'uk', label: '乌克兰语', native: 'Українська', en: 'Ukrainian' },
    { code: 'hi', label: '印地语', native: 'हिन्दी', en: 'Hindi' }
  ];

  const LANG_MAP_BY_CODE = {};
  LANGUAGES.forEach(function (l) { LANG_MAP_BY_CODE[l.code] = l; });

  function getLanguageName(code) {
    const l = LANG_MAP_BY_CODE[code];
    return l ? l.native + ' (' + l.label + ')' : code;
  }

  function getLanguageEnName(code) {
    const l = LANG_MAP_BY_CODE[code];
    return l ? l.en : code;
  }

  function getLanguageLabel(code) {
    const l = LANG_MAP_BY_CODE[code];
    return l ? l.label : code;
  }

  /**
   * 生成 <select> 的 <option> 列表
   * opts: { allowEmpty, emptyLabel, compact }
   *   allowEmpty: 在列表顶部加入空值选项，用于“取消选择目标语言”
   *   compact:    只显示中文标签（简体中文 / 英语），避免下拉框被 “简体中文 · 简体中文” 撑长
   */
  function buildLanguageOptions(selectEl, selected, includeAuto, opts) {
    opts = opts || {};
    selectEl.textContent = '';
    if (opts.allowEmpty) {
      const o = document.createElement('option');
      o.value = '';
      o.textContent = opts.emptyLabel || '不选择目标语言（取消选择）';
      if (!selected) o.selected = true;
      selectEl.appendChild(o);
    }
    if (includeAuto) {
      const o = document.createElement('option');
      o.value = 'auto';
      o.textContent = '自动检测';
      if (selected === 'auto') o.selected = true;
      selectEl.appendChild(o);
    }
    LANGUAGES.forEach(function (l) {
      const o = document.createElement('option');
      o.value = l.code;
      o.textContent = opts.compact ? l.label : (l.label === l.native ? l.label : l.label + ' · ' + l.native);
      if (l.code === selected) o.selected = true;
      selectEl.appendChild(o);
    });
  }

  /** 无依赖的简易语种识别（备用；MyMemory 已改用服务端 autodetect） */
  function detectLanguageSimple(text) {
    const s = String(text || '');
    if (/[\u3040-\u30ff]/.test(s)) return 'ja';
    if (/[\uac00-\ud7af]/.test(s)) return 'ko';
    if (/[\u4e00-\u9fff]/.test(s)) return 'zh-CN';
    if (/[\u0400-\u04ff]/.test(s)) return 'ru';
    if (/[\u0600-\u06ff]/.test(s)) return 'ar';
    if (/[\u0e00-\u0e7f]/.test(s)) return 'th';
    if (/[A-Za-z]/.test(s)) return 'en';
    return 'en';
  }