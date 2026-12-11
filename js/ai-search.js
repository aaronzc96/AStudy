// AI 入口逻辑：点击圆形按钮展开下拉
// 有输入内容时按站点能力直达提问：
//   mode 'query' → 拼接 {q} 直接带着问题打开
//   mode 'copy'  → 复制问题到剪贴板后打开站点
//   mode 'open'  → 仅打开站点（不支持 URL 直问）
const AISearch = {
  setOpen(select, open) {
    select.classList.toggle('open', open);
    document.body.classList.toggle('ai-open', open);
  },

  init() {
    const select = document.getElementById('aiSelect');
    if (!select) return;

    const options = select.querySelectorAll('.cs-option');

    // 在 pointerdown 阶段就清除搜索聚焦态，避免 click 到达前出现一帧父级模糊。
    select.addEventListener('pointerdown', () => {
      document.body.classList.remove('search-focused');
    });

    // 点击圆形按钮展开/收起
    select.addEventListener('click', (e) => {
      e.stopPropagation();
      // AI 入口位于搜索框之外。若刚才正在输入，清掉搜索聚焦态，
      // 否则 topbar 会被 body.search-focused 的整块 blur 规则一起模糊。
      document.body.classList.remove('search-focused');
      const searchBox = document.getElementById('searchBox');
      if (searchBox) searchBox.classList.remove('focus-locked');
      const searchInput = document.getElementById('searchInput');
      if (searchInput && document.activeElement === searchInput) searchInput.blur();
      document.querySelectorAll('.custom-select.open').forEach(el => {
        if (el !== select) el.classList.remove('open');
      });
      // 关闭历史下拉框和引擎下拉框
      if (typeof Search !== 'undefined') {
        Search.hideHistory();
        const enginePopover = document.getElementById('enginePopover');
        if (enginePopover) enginePopover.classList.remove('show');
      }
      this.setOpen(select, !select.classList.contains('open'));
    });

    // 点击选项：带上输入框中的问题跳转
    options.forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setOpen(select, false);
        const site = AI_SITES[opt.dataset.value];
        if (!site || !site.home) return;
        const input = document.getElementById('searchInput');
        const q = (input && input.value || '').trim();
        this.go(site, q);
      });
    });

    // 点击其它区域时同步清理状态，避免父级模糊规则残留。
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#aiSelect')) this.setOpen(select, false);
    });
  },

  go(site, q) {
    const siteName = I18n.siteName(site.name);
    // 无输入或站点不支持 URL 直问 → 仅打开主页
    if (!q || site.mode !== 'query' || !site.url || !site.url.includes('{q}')) {
      if (site.mode === 'copy' && q) {
        navigator.clipboard.writeText(q).then(() => {
          chrome.tabs.create({ url: site.home });
          App.toast(I18n.t(`问题已复制，粘贴到 ${site.name} 即可提问`,
            `Copied your question. Paste it into ${siteName}`), 'ok');
          this.clearInput();
        });
        return;
      }
      chrome.tabs.create({ url: site.home });
      App.toast(q
        ? I18n.t(`正在打开 ${site.name}，请粘贴你的问题`, `Opening ${siteName}. Paste your question there`)
        : I18n.t(`正在打开 ${site.name}...`, `Opening ${siteName}…`), 'ok');
      if (q) this.clearInput();
      return;
    }
    // query 模式：直接带着问题打开
    const url = site.url.replace('{q}', encodeURIComponent(q));
    chrome.tabs.create({ url });
    App.toast(I18n.t(`正在向 ${site.name} 提问...`, `Asking ${siteName}…`), 'ok');
    this.clearInput();
  },

  clearInput() {
    const input = document.getElementById('searchInput');
    if (input) {
      input.value = '';
      input.dispatchEvent(new Event('input'));
    }
  }
};
