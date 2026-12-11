// Runtime language switch. User content and stored settings are never translated.
const I18n = {
  lang: 'zh',
  originals: new Map(),
  text: {
    '.brand-text': 'A Quiet Study',
    '#historyClearBtn': 'Clear',
    '.history-head span': 'History',
    '#engineEditBtn': 'Edit',
    '#engineModal .modal-head h3': 'Search engines',
    '#engineAddBtn': '+ Add search engine',
    '#engineSaveBtn': 'Save',
    '.footer-actions .footer-group:nth-child(1) .footer-menu-trigger': 'Verse',
    '.footer-actions .footer-group:nth-child(2) .footer-menu-trigger': 'Background',
    '#exportPoemsBtn': 'Export poems',
    '#importPoemsBtn': 'Import poems',
    '#resetPoemsBtn': 'Restore defaults',
    '#refreshBgBtn': 'Get 10 new backgrounds',
    '#exportBgBtn': 'Export backgrounds',
    '#importBgBtn': 'Import backgrounds',
    '#exportOfflinePackBtn': 'Export offline pack',
    '#importOfflinePackBtn': 'Import offline pack',
    '.bp-title': 'Bookmarks',
    '#favPermBtn': 'Enable site icons',
    '.view-btn[data-mode="folder"]': 'Folders',
    '.view-btn[data-mode="smart"]': 'Smart',
    '#emptyTip p': 'No bookmarks yet. Add a few in your browser.',
    '#editModal .modal-head h3': 'Edit bookmark',
    '#editModal .form-label:nth-child(1) span': 'Name',
    '#editModal .form-label:nth-child(2) span': 'URL',
    '#editModal .edit-choice-panel:nth-child(1) .edit-choice-head span': 'Bookmark folder',
    '#editModal .edit-choice-panel:nth-child(2) .edit-choice-head span': 'Smart category',
    '#editAddFolder': '+ New',
    '#editNewFolderConfirm': 'Add',
    '#cancelEdit': 'Cancel',
    '#saveEdit': 'Save',
    '.cs-option[data-value="qwen"]': 'Qwen',
    '.cs-option[data-value="yiyan"]': 'ERNIE',
    '.cs-option[data-value="doubao"]': 'Doubao',
    '.cs-option[data-value="yuanbao"]': 'Yuanbao'
  },
  attrs: [
    ['#bookmarkSearch', 'placeholder', 'Search bookmarks…'],
    ['#searchInput', 'placeholder', 'Search for anything…'],
    ['#bookmarkPanelBtn', 'title', 'Bookmarks'],
    ['#engineIconBtn', 'title', 'Change search engine'],
    ['#quoteDetail', 'aria-label', 'Full poem'],
    ['#quoteCloseBtn', 'title', 'Close poem'],
    ['#quoteCloseBtn', 'aria-label', 'Close poem'],
    ['#petMenuBtn', 'title', 'Show or hide the Westie'],
    ['#perfModeBtn', 'title', 'Reduce visual effects for better performance'],
    ['#exportPoemsBtn', 'title', 'Export the current poem collection as JSON'],
    ['#importPoemsBtn', 'title', 'Import poems from JSON'],
    ['#resetPoemsBtn', 'title', 'Restore built-in poems'],
    ['#refreshBgBtn', 'title', 'Fetch 10 new backgrounds'],
    ['#exportBgBtn', 'title', 'Export cached backgrounds as JSON'],
    ['#importBgBtn', 'title', 'Import backgrounds from JSON'],
    ['#exportOfflinePackBtn', 'title', 'Export cached content for offline use'],
    ['#importOfflinePackBtn', 'title', 'Import cached backgrounds and quotes'],
    ['#favPermBtn', 'title', 'Site icons require permission to access websites'],
    ['#bpClose', 'title', 'Close'],
    ['#editModal .edit-choice-panel:nth-child(1)', 'aria-label', 'Bookmark folder'],
    ['#editModal .edit-choice-panel:nth-child(2)', 'aria-label', 'Smart category'],
    ['#editFolderChoices', 'aria-label', 'Bookmark folder'],
    ['#editSmartChoices', 'aria-label', 'Smart category'],
    ['#editNewFolderName', 'placeholder', 'Folder name'],
    ['#editNewFolderName', 'aria-label', 'New folder name']
  ],

  init() {
    let saved;
    try { saved = localStorage.getItem('astudy_language'); } catch (e) { /* Use browser language. */ }
    this.lang = saved === 'en' || saved === 'zh' ? saved
      : /^zh(?:-|_|$)/i.test(navigator.language || '') ? 'zh' : 'en';
    this.apply();
    document.getElementById('languageToggle')?.addEventListener('click', () => {
      this.set(this.lang === 'zh' ? 'en' : 'zh');
    });
  },

  set(lang) {
    if (lang === this.lang || !['zh', 'en'].includes(lang)) return;
    this.lang = lang;
    try { localStorage.setItem('astudy_language', lang); } catch (e) { /* Session only. */ }
    this.apply();
    document.dispatchEvent(new Event('astudy:languagechange'));
  },

  apply() {
    const en = this.lang === 'en';
    document.documentElement.lang = en ? 'en' : 'zh-CN';
    document.documentElement.dataset.lang = this.lang;
    document.title = en ? 'A Quiet Study' : '一间书房';
    for (const [selector, value] of Object.entries(this.text)) {
      const el = document.querySelector(selector);
      if (!el || !value) continue;
      const key = `${selector}:text`;
      if (!this.originals.has(key)) this.originals.set(key, el.textContent);
      el.textContent = en ? value : this.originals.get(key);
    }
    for (const [selector, attr, value] of this.attrs) {
      const el = document.querySelector(selector);
      if (!el) continue;
      const key = `${selector}:${attr}`;
      if (!this.originals.has(key)) this.originals.set(key, el.getAttribute(attr));
      const text = en ? value : this.originals.get(key);
      if (text == null) el.removeAttribute(attr);
      else el.setAttribute(attr, text);
    }
    const toggle = document.getElementById('languageToggle');
    if (toggle) {
      toggle.textContent = en ? '中文' : 'EN';
      toggle.title = en ? 'Switch to Chinese' : '切换为英文';
      toggle.setAttribute('aria-label', toggle.title);
    }
    document.querySelectorAll('.eer-name').forEach(input => {
      input.placeholder = en ? 'Name' : '名称';
    });
    document.querySelectorAll('.eer-url').forEach(input => {
      input.placeholder = en ? 'URL (including ?q=)' : 'URL（含?q=）';
    });
  },

  t(zh, en) { return this.lang === 'en' ? en : zh; },

  categoryName(category) {
    if (this.lang !== 'en') return category.name;
    const names = {
      ai: 'AI', dev: 'Development', video: 'Video & Music', social: 'Social',
      shopping: 'Shopping', news: 'News', finance: 'Finance',
      productivity: 'Productivity', learning: 'Learning', cloud: 'Cloud Storage',
      search: 'Search Engines', other: 'Other Sites'
    };
    return names[category.key] || category.name;
  },

  siteName(name) {
    if (this.lang !== 'en') return name;
    return { 通义千问: 'Qwen', 文心一言: 'ERNIE', 豆包: 'Doubao', 元宝: 'Yuanbao' }[name] || name;
  }
};
