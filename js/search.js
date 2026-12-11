// 搜索引擎逻辑：图标切换 + 编辑 + 整页背景模糊联动 + 历史查询
const Search = {
  current: 'google',
  engines: {}, // 当前生效的引擎集合（默认 + 用户自定义）
  history: [], // 搜索历史记录
  historyActiveIdx: -1, // 键盘导航当前高亮项
  _composing: false, // 是否处于输入法组合输入中（拼音未上屏）

  init() {
    this.loadEngines();
    this.loadHistory();
    this.bind();
    // 恢复上次选择
    Storage.getSetting('search_engine', 'google').then(v => {
      this.setCurrent(v, false);
    });
  },

  // 加载引擎：默认 + 用户自定义（用户覆盖同名默认）
  async loadEngines() {
    this.engines = { ...SEARCH_ENGINES };
    try {
      const stored = await Storage.getAll('custom_engines');
      if (stored.custom_engines && typeof stored.custom_engines === 'object') {
        Object.assign(this.engines, stored.custom_engines);
      }
    } catch (e) { console.warn('[引擎] 读取自定义失败:', e); }
    // 若当前引擎不在列表中，回退到 google
    if (!this.engines[this.current]) this.current = 'google';
    this.renderIcon();
    this.renderPopover();
  },

  // 加载历史记录
  async loadHistory() {
    try {
      const stored = await Storage.get('search_history');
      this.history = Array.isArray(stored) ? stored : [];
    } catch (e) {
      this.history = [];
    }
  },

  // 保存历史记录
  async saveHistory() {
    try {
      await Storage.set('search_history', this.history);
    } catch (e) {
      console.warn('[搜索] 保存历史失败:', e);
    }
  },

  // 添加搜索记录到历史
  addToHistory(q) {
    if (!q) return;
    // 去重：如果已存在，移到最前
    const idx = this.history.indexOf(q);
    if (idx > -1) {
      this.history.splice(idx, 1);
    }
    // 添加到最前
    this.history.unshift(q);
    // 最多保存 30 条
    if (this.history.length > 30) {
      this.history = this.history.slice(0, 30);
    }
    this.saveHistory();
  },

  // 渲染历史记录列表
  // 性能关键：打字/退格的每个按键都会走到这里。
  // 1) 内容与上次一致时只切换高亮 class，不重建 DOM ——
  //    反复重建会迫使带 backdrop-filter 的下拉面板整块重新计算，是输入卡顿的主因
  // 2) 点击/删除用事件委托，只在 bind() 里绑定一次
  _lastHistorySig: '',

  renderHistory(filterText = '') {
    const list = document.getElementById('historyList');
    if (!list) return;

    const filtered = this.getFilteredHistory(filterText);

    if (!filtered.length) {
      const emptyMsg = `<div class="history-empty">${filterText
        ? I18n.t('无匹配的历史记录', 'No matching searches')
        : I18n.t('暂无搜索记录', 'No recent searches')}</div>`;
      if (this._lastHistorySig !== emptyMsg) {
        list.innerHTML = emptyMsg;
        this._lastHistorySig = emptyMsg;
      }
      return;
    }

    // 签名相同（同样的过滤结果）：只更新高亮，不重建 DOM
    const sig = filterText + '\u0000' + filtered.join('\u0001');
    if (sig === this._lastHistorySig) {
      list.querySelectorAll('.history-item').forEach(el => {
        el.classList.toggle('active', parseInt(el.dataset.idx, 10) === this.historyActiveIdx);
      });
      return;
    }

    const items = filtered.map((q, i) => `
      <div class="history-item${i === this.historyActiveIdx ? ' active' : ''}" data-idx="${i}" data-value="${this.escape(q)}">
        <span class="hi-icon">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
        </span>
        <span class="hi-text">${this.escape(q)}</span>
        <button class="hi-del" title="${I18n.t('删除这条记录', 'Remove this search')}" data-value="${this.escape(q)}">×</button>
      </div>
    `).join('');

    list.innerHTML = items;
    this._lastHistorySig = sig;
  },

  // 从历史中删除一条记录
  removeFromHistory(q) {
    this.history = this.history.filter(item => item !== q);
    this.saveHistory();
    const input = document.getElementById('searchInput');
    this.renderHistory(input ? input.value.trim() : '');
  },

  // 显示历史下拉框
  showHistory() {
    const historyPopover = document.getElementById('historyPopover');
    const enginePopover = document.getElementById('enginePopover');
    if (!historyPopover) return;
    // 关闭引擎下拉框
    if (enginePopover) enginePopover.classList.remove('show');
    this.historyActiveIdx = -1;
    this.renderHistory();
    historyPopover.classList.add('show');
  },

  // 隐藏历史下拉框
  hideHistory() {
    const historyPopover = document.getElementById('historyPopover');
    if (historyPopover) {
      historyPopover.classList.remove('show');
    }
    this.historyActiveIdx = -1;
  },

  // 转义HTML
  escape(s) {
    if (!s) return '';
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  },

  // 渲染当前引擎图标到按钮上
  renderIcon() {
    const el = document.getElementById('engineIconCurrent');
    if (!el) return;
    const eng = this.engines[this.current];
    el.innerHTML = eng ? eng.icon : '';
  },

  // 渲染下拉面板引擎列表
  renderPopover() {
    const list = document.getElementById('enginePopoverList');
    if (!list) return;
    list.innerHTML = Object.keys(this.engines).map(key => {
      const eng = this.engines[key];
      const active = key === this.current ? ' active' : '';
      const name = key === 'baidu' && eng.name === '百度'
        ? I18n.t(eng.name, 'Baidu') : eng.name;
      return `
        <div class="engine-popover-item${active}" data-key="${key}" title="${name}">
          <span class="epi-icon">${eng.icon}</span>
          <span class="epi-name">${name}</span>
        </div>
      `;
    }).join('');
  },

  // 设置当前引擎
  setCurrent(key, focusInput = true) {
    if (!this.engines[key]) return;
    this.current = key;
    this.renderIcon();
    this.renderPopover();
    Storage.setSetting('search_engine', key);
    if (focusInput) {
      const input = document.getElementById('searchInput');
      if (input) input.focus();
    }
  },

  // 绑定事件
  bind() {
    const btn = document.getElementById('engineIconBtn');
    const popover = document.getElementById('enginePopover');
    const searchBox = document.getElementById('searchBox');
    const input = document.getElementById('searchInput');
    const historyPopover = document.getElementById('historyPopover');
    const historyClearBtn = document.getElementById('historyClearBtn');
    if (!btn || !popover || !searchBox || !input) return;

    // 点击图标按钮：展开/收起下拉（用 mousedown 防止 input 失焦）
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault(); // 阻止 input 失焦
      e.stopPropagation();
      // 关闭历史下拉框
      this.hideHistory();
      popover.classList.toggle('show');
      searchBox.classList.add('focus-locked');
    });

    // 点击下拉项：切换引擎
    popover.addEventListener('mousedown', (e) => {
      e.preventDefault(); // 防止 input 失焦
    });
    popover.addEventListener('click', (e) => {
      const item = e.target.closest('.engine-popover-item');
      if (item) {
        e.stopPropagation();
        this.setCurrent(item.dataset.key);
        popover.classList.remove('show');
      }
    });

    // 输入框聚焦：显示历史记录 + 整页模糊
    input.addEventListener('focus', () => {
      document.body.classList.add('search-focused');
      searchBox.classList.add('focus-locked');
      // 显示历史记录
      if (!input.value.trim()) {
        this.showHistory();
      }
    });

    // 中文输入法（IME）组合期间：完全不做任何 DOM 操作
    // 组合过程中改 DOM 会打断 Chrome 的输入法合成，逐键触发重排 + 毛玻璃重算 = 卡顿
    // 组合结束（compositionend）后再补一次渲染即可
    input.addEventListener('compositionstart', () => { this._composing = true; });
    input.addEventListener('compositionend', () => {
      this._composing = false;
      // 上屏后补渲染一次（input 事件在 compositionend 之后由浏览器补发，这里兜底）
      if (historyPopover && historyPopover.classList.contains('show')) {
        this.historyActiveIdx = -1;
        this.renderHistory(input.value.trim());
      }
    });

    // 输入框输入时：过滤历史或隐藏历史
    // rAF 合帧：快速打字/连按退格时每帧最多渲染一次，不逐键重建
    let historyRenderPending = false;
    input.addEventListener('input', (e) => {
      // 组合输入中直接返回：拼音还没上屏，拿去匹配历史没有意义，只会拖慢输入法
      if (this._composing || e.isComposing) return;
      if (!(historyPopover && historyPopover.classList.contains('show'))) return;
      if (historyRenderPending) return;
      historyRenderPending = true;
      requestAnimationFrame(() => {
        historyRenderPending = false;
        this.historyActiveIdx = -1;
        this.renderHistory(input.value.trim());
      });
    });

    // 历史列表事件委托：只在初始化时绑定一次（配合 renderHistory 的按需重建）
    const historyListEl = document.getElementById('historyList');
    if (historyListEl) {
      historyListEl.addEventListener('mousedown', (e) => {
        const item = e.target.closest('.history-item');
        if (!item) return;
        e.preventDefault();
        const delBtn = e.target.closest('.hi-del');
        if (delBtn) {
          e.stopPropagation();
          this.removeFromHistory(delBtn.dataset.value);
          return;
        }
        const val = item.dataset.value;
        if (val) {
          input.value = val;
          this.hideHistory();
          this.doSearch(val);
        }
      });
    }

    input.addEventListener('blur', () => {
      // 延迟检查，让下拉的 mousedown/click 先处理
      setTimeout(() => {
        // 如果引擎下拉正打开，保持锁定状态，不让 input 失焦
        if (popover.classList.contains('show')) {
          input.focus(); // 重新聚焦
          return;
        }
        // 如果历史下拉正打开，也保持锁定状态
        if (historyPopover && historyPopover.classList.contains('show')) {
          input.focus();
          return;
        }
        document.body.classList.remove('search-focused');
        searchBox.classList.remove('focus-locked');
      }, 100);
    });

    // 回车搜索
    input.addEventListener('keydown', (e) => {
      // 输入法组合期间的一切按键都交还输入法：
      // 1) 选候选词时的方向键不再被历史列表导航抢走
      // 2) 用回车确认候选词不会直接发起搜索（原先会）
      if (e.isComposing || this._composing || e.keyCode === 229) return;

      // 如果历史下拉框显示中，支持键盘导航
      if (historyPopover && historyPopover.classList.contains('show')) {
        const filtered = this.getFilteredHistory(input.value.trim());
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (filtered.length) {
            this.historyActiveIdx = (this.historyActiveIdx + 1) % Math.min(filtered.length, 8);
            this.renderHistory(input.value.trim());
          }
          return;
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (filtered.length) {
            this.historyActiveIdx = (this.historyActiveIdx - 1 + Math.min(filtered.length, 8)) % Math.min(filtered.length, 8);
            this.renderHistory(input.value.trim());
          }
          return;
        } else if (e.key === 'Enter') {
          // 如果有高亮项，使用高亮项
          if (this.historyActiveIdx >= 0 && filtered[this.historyActiveIdx]) {
            e.preventDefault();
            const val = filtered[this.historyActiveIdx];
            input.value = val;
            this.hideHistory();
            this.doSearch(val);
            return;
          }
        } else if (e.key === 'Escape') {
          this.hideHistory();
          return;
        }
      }

      if (e.key === 'Enter') {
        this.doSearch(input.value.trim());
      }
    });

    // 清空历史按钮
    if (historyClearBtn) {
      historyClearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.clearHistory();
      });
    }

    // 点击页面其他位置关闭下拉并解除模糊
    document.addEventListener('mousedown', (e) => {
      if (!e.target.closest('#searchBox')) {
        popover.classList.remove('show');
        this.hideHistory();
        document.body.classList.remove('search-focused');
        searchBox.classList.remove('focus-locked');
        input.blur();
      }
    });

    // ESC 关闭
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        popover.classList.remove('show');
        this.hideHistory();
      }
    });

    // 编辑弹窗
    this.bindEditModal();
  },

  // 获取过滤后的历史记录
  getFilteredHistory(filterText = '') {
    if (!filterText) return this.history;
    return this.history.filter(q =>
      q.toLowerCase().includes(filterText.toLowerCase())
    );
  },

  // 清空历史记录
  clearHistory() {
    if (!this.history.length) return;
    if (!confirm(I18n.t('确定清空所有搜索历史吗？', 'Clear all search history?'))) return;
    this.history = [];
    this.saveHistory();
    this.renderHistory();
  },

  // ============== 编辑弹窗 ==============
  bindEditModal() {
    const editBtn = document.getElementById('engineEditBtn');
    const modal = document.getElementById('engineModal');
    const closeBtn = document.getElementById('engineModalClose');
    const saveBtn = document.getElementById('engineSaveBtn');
    const addBtn = document.getElementById('engineAddBtn');
    const list = document.getElementById('engineEditList');
    if (!editBtn || !modal) return;

    // 渲染编辑列表
    const renderEditList = (engines) => {
      list.innerHTML = Object.keys(engines).map(key => {
        const eng = engines[key];
        const displayName = key === 'baidu' && eng.name === '百度'
          ? I18n.t('百度', 'Baidu') : eng.name;
        return `
          <div class="engine-edit-row" data-key="${key}">
            <span class="eer-icon">${eng.icon}</span>
            <input type="text" class="eer-name" value="${displayName}" placeholder="${I18n.t('名称', 'Name')}" />
            <input type="text" class="eer-url" value="${eng.url}" placeholder="${I18n.t('URL（含?q=）', 'URL (including ?q=)')}" />
            <button type="button" class="eer-del">×</button>
          </div>
        `;
      }).join('');
      // 绑定删除
      list.querySelectorAll('.eer-del').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const row = e.target.closest('.engine-edit-row');
          if (row) row.remove();
        });
      });
    };

    // 打开编辑
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      document.getElementById('enginePopover').classList.remove('show');
      this.hideHistory();
      renderEditList(this.engines);
      modal.style.display = 'grid';
    });

    closeBtn.addEventListener('click', () => { modal.style.display = 'none'; });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.style.display = 'none';
    });

    // 添加新行
    addBtn.addEventListener('click', () => {
      const tempKey = 'new_' + Date.now();
      const row = document.createElement('div');
      row.className = 'engine-edit-row';
      row.dataset.key = tempKey;
      row.innerHTML = `
        <span class="eer-icon">🔍</span>
        <input type="text" class="eer-name" value="" placeholder="${I18n.t('名称', 'Name')}" />
        <input type="text" class="eer-url" value="" placeholder="${I18n.t('URL（含?q=）', 'URL (including ?q=)')}" />
        <button type="button" class="eer-del">×</button>
      `;
      row.querySelector('.eer-del').addEventListener('click', () => row.remove());
      list.appendChild(row);
    });

    // 保存
    saveBtn.addEventListener('click', async () => {
      const rows = list.querySelectorAll('.engine-edit-row');
      const custom = {};
      rows.forEach(row => {
        const name = row.querySelector('.eer-name').value.trim();
        const url = row.querySelector('.eer-url').value.trim();
        if (!name || !url) return;
        // 用 name 生成 key
        const key = name.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
        custom[key] = { name, url, icon: row.querySelector('.eer-icon').innerHTML };
      });
      await Storage.setAll({ custom_engines: custom });
      modal.style.display = 'none';
      await this.loadEngines();
      App.toast(I18n.t('搜索引擎已保存', 'Search engines saved'), 'ok');
    });
  },

  doSearch(q) {
    if (!q) return;
    // 添加到历史记录
    this.addToHistory(q);
    this.hideHistory();
    const engine = this.engines[this.current] || SEARCH_ENGINES.google;
    const url = engine.url + encodeURIComponent(q);
    chrome.tabs.create({ url });
  }
};
