// 书签模块：右上角搜索建议 + 书签管理面板（文件夹 / 智能分类双视图）
const Bookmarks = {
  tree: [],           // 原始书签树
  flatBookmarks: [],  // 所有书签平铺列表
  folderNames: new Map(), // 文件夹 id → 名称（一次遍历构建，避免 O(n²)）
  groups: [],         // 当前展示的分组
  viewMode: 'folder', // 'folder' | 'smart'
  panelOpen: false,
  searchKeyword: '',
  expandedGroupKey: null,
  searchAutoExpand: false,
  panelRendered: false,

  // 智能分类颜色映射（统一绿青冷色调，护眼）
  smartColors: {
    ai: '#7db9a8', dev: '#4fd8ff', video: '#8aa8b8', social: '#a8c4b0',
    shopping: '#8fb8a0', news: '#6ed4ff', finance: '#5cffaf',
    productivity: '#9aa7ff', learning: '#7db9a8', cloud: '#7ee2ff',
    search: '#a0a0a0', other: '#6e779b'
  },

  async init() {
    this.viewMode = await Storage.getSetting('bookmark_view_mode', 'folder');
    await this.checkFaviconPerm();
    this.bindPanelControls();
    this.bindEditModal();
    this.bindFaviconErrorDelegate();
    this.bindSearch();
    this.load();
    // 监听书签变更
    chrome.bookmarks.onCreated.addListener(() => this.load());
    chrome.bookmarks.onRemoved.addListener(() => this.load());
    chrome.bookmarks.onChanged.addListener(() => this.load());
    chrome.bookmarks.onMoved.addListener(() => this.load());
  },

  // favicon 权限检测：_favicon API 需要对目标站点有 host 权限
  // 未授权时显示首字母占位符，可在面板中一键授权开启网站图标
  async checkFaviconPerm() {
    try {
      this.faviconAllowed = await chrome.permissions.contains({ origins: ['<all_urls>'] });
    } catch (e) {
      this.faviconAllowed = false;
    }
  },

  // ============== 数据加载 ==============
  load() {
    try {
      chrome.bookmarks.getTree((tree) => {
        if (chrome.runtime.lastError) {
          console.error('[书签] getTree 错误:', chrome.runtime.lastError);
          document.body.classList.add('loaded');
          return;
        }
        this.tree = tree || [];
        this.panelRendered = false;
        this.flatBookmarks = [];
        this.folderNames = new Map();
        const roots = (tree[0] && tree[0].children) || [];
        roots.forEach(root => this.indexTree(root));

        if (this.panelOpen) this.render();
        // 书签数据加载完成后，触发页面淡入
        if (!document.body.classList.contains('loaded')) {
          requestAnimationFrame(() => requestAnimationFrame(() => {
            document.body.classList.add('loaded');
          }));
        }
      });
    } catch (e) {
      console.error('[书签] load 异常:', e);
      document.body.classList.add('loaded');
    }
  },

  // 单次 DFS：同时收集书签与建立文件夹 id→名称映射
  indexTree(node, folderName) {
    if (!node) return;
    if (node.url) {
      this.flatBookmarks.push({
        id: node.id,
        title: node.title || node.url,
        url: node.url,
        parentId: node.parentId,
        folderName: folderName || '未分类'
      });
    } else {
      const name = node.title || '未分类';
      if (node.parentId) this.folderNames.set(node.id, name);
      (node.children || []).forEach(child => this.indexTree(child, name));
    }
  },

  // 按关键字过滤平铺列表
  filterByKeyword(list) {
    if (!this.searchKeyword) return list;
    const kw = this.searchKeyword;
    return list.filter(bm => {
      const title = (bm.title || '').toLowerCase();
      const url = (bm.url || '').toLowerCase();
      return title.includes(kw) || url.includes(kw);
    });
  },

  // 构建分组：文件夹视图按原目录，智能视图用分类器
  buildGroups(list) {
    if (this.viewMode === 'smart' && typeof Classifier !== 'undefined') {
      return Classifier.group(list);
    }
    const map = new Map();
    list.forEach(bm => {
      const folder = bm.folderName || '未分类';
      if (!map.has(folder)) map.set(folder, []);
      map.get(folder).push(bm);
    });
    return [...map.entries()].map(([name, bookmarks]) => ({ name, bookmarks }));
  },

  // ============== 面板控制 ==============
  bindPanelControls() {
    const btn = document.getElementById('bookmarkPanelBtn');
    const panel = document.getElementById('bookmarkPanel');
    const backdrop = document.getElementById('panelBackdrop');
    const closeBtn = document.getElementById('bpClose');
    if (!btn || !panel) return;
    this.bindItemEvents();

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.togglePanel();
    });
    if (backdrop) backdrop.addEventListener('click', () => this.closePanel());
    if (closeBtn) closeBtn.addEventListener('click', () => this.closePanel());

    // 视图切换
    const switcher = document.getElementById('viewSwitch');
    if (switcher) {
      switcher.querySelectorAll('.view-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.mode === this.viewMode);
        b.addEventListener('click', () => this.setViewMode(b.dataset.mode));
      });
    }

    // 网站图标授权按钮（未授权时显示）
    const favBtn = document.getElementById('favPermBtn');
    if (favBtn) {
      favBtn.style.display = this.faviconAllowed ? 'none' : '';
      favBtn.addEventListener('click', async () => {
        try {
          const granted = await chrome.permissions.request({ origins: ['<all_urls>'] });
          if (granted) {
            await this.checkFaviconPerm();
            favBtn.style.display = 'none';
            this.render();
            App.toast('网站图标已开启', 'ok');
          }
        } catch (e) { /* 用户拒绝或环境不支持 */ }
      });
    }

    // ESC 关闭面板
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.panelOpen) this.closePanel();
    });

    // 点击页面其他位置不关面板（面板是持久抽屉），仅遮罩/按钮可控
  },

  togglePanel() {
    this.panelOpen ? this.closePanel() : this.openPanel();
  },

  openPanel() {
    this.panelOpen = true;
    const panel = document.getElementById('bookmarkPanel');
    const backdrop = document.getElementById('panelBackdrop');
    if (panel) panel.classList.add('open');
    if (backdrop) backdrop.classList.add('show');
    if (!this.panelRendered) this.render();
  },

  closePanel() {
    this.panelOpen = false;
    const panel = document.getElementById('bookmarkPanel');
    const backdrop = document.getElementById('panelBackdrop');
    if (panel) panel.classList.remove('open');
    if (backdrop) backdrop.classList.remove('show');
  },

  async setViewMode(mode) {
    if (mode !== 'folder' && mode !== 'smart') return;
    this.viewMode = mode;
    this.expandedGroupKey = null;
    this.searchAutoExpand = Boolean(this.searchKeyword);
    await Storage.setSetting('bookmark_view_mode', mode);
    const switcher = document.getElementById('viewSwitch');
    if (switcher) {
      switcher.querySelectorAll('.view-btn').forEach(b =>
        b.classList.toggle('active', b.dataset.mode === mode));
    }
    this.render();
  },
  // ============== 面板渲染 ==============
  render() {
    const container = document.getElementById('bookmarkGroups');
    const emptyTip = document.getElementById('emptyTip');
    if (!container) return;
    this.panelRendered = true;

    // 应用搜索过滤（顶栏搜索框输入时联动过滤面板）
    const filtered = this.filterByKeyword(this.flatBookmarks);

    if (!filtered.length) {
      container.innerHTML = '';
      this.expandedGroupKey = null;
      this.searchAutoExpand = false;
      if (emptyTip) {
        emptyTip.style.display = 'block';
        const p = emptyTip.querySelector('p');
        if (p) p.textContent = this.searchKeyword
          ? `未找到匹配「${this.searchKeyword}」的书签`
          : '还没有书签，去浏览器里收藏几个吧';
      }
      return;
    }
    if (emptyTip) emptyTip.style.display = 'none';

    // 搜索时把全部匹配项放在同一个结果列表，不受文件夹折叠状态限制。
    this.groups = this.searchKeyword
      ? [{ name: '搜索结果', key: 'search-results', bookmarks: filtered }]
      : this.buildGroups(filtered);
    // 按书签数排序，多的在前
    this.groups.sort((a, b) => b.bookmarks.length - a.bookmarks.length);
    const groupKey = (group) => `${this.viewMode}:${group.key || group.name}`;
    if (!this.groups.some(g => groupKey(g) === this.expandedGroupKey)) {
      this.expandedGroupKey = null;
    }
    const resetSearchScroll = this.searchAutoExpand;
    if (this.searchAutoExpand && this.groups.length) {
      this.expandedGroupKey = groupKey(this.groups[0]);
      this.searchAutoExpand = false;
    }

    container.innerHTML = this.groups.map((g, idx) => {
      const meta = this.groupMeta(g);
      const expanded = this.expandedGroupKey === groupKey(g);
      return `
        <div class="group-card${expanded ? '' : ' collapsed'}" data-idx="${idx}">
          <button type="button" class="group-head" aria-expanded="${expanded}">
            <div class="group-name">
              <span class="group-icon" style="color:${meta.color}">${App.escapeHtml(meta.icon)}</span>
              <span>${App.escapeHtml(g.name)}</span>
              <span class="group-count">${g.bookmarks.length}</span>
            </div>
            <svg class="group-toggle" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </button>
          <div class="group-body">${expanded ? g.bookmarks.map(bm => this.renderItem(bm)).join('') : ''}</div>
        </div>
      `;
    }).join('');

    this.bindGroupEvents();
    if (resetSearchScroll) {
      const scrollBody = container.closest('.bp-body');
      if (scrollBody) scrollBody.scrollTop = 0;
    }
  },

  groupMeta(g) {
    if (this.viewMode === 'smart' && g.key && this.smartColors[g.key]) {
      return { color: this.smartColors[g.key], icon: this.categoryIcon(g.key) };
    }
    return { color: '#4fd8ff', icon: g.name.charAt(0).toUpperCase() };
  },

  categoryIcon(key) {
    const map = {
      ai: 'AI', dev: '</>', video: '▶', social: '@', shopping: '購',
      news: 'N', finance: '$', productivity: '✓', learning: '✎',
      cloud: '☁', search: 'Q', other: '#'
    };
    return map[key] || key.charAt(0).toUpperCase();
  },

  lighten(hex, amount) {
    const num = parseInt(hex.replace('#', ''), 16);
    const r = Math.min(255, (num >> 16) + amount);
    const g = Math.min(255, ((num >> 8) & 0x00FF) + amount);
    const b = Math.min(255, (num & 0x0000FF) + amount);
    return `rgb(${r},${g},${b})`;
  },

  renderItem(bm) {
    const detail = this.searchKeyword
      ? `${this.hostOf(bm.url)} · ${bm.folderName || '未分类'}`
      : this.hostOf(bm.url);
    return `
      <div class="bookmark-item" data-id="${bm.id}" data-url="${App.escapeHtml(bm.url)}" data-title="${App.escapeHtml(bm.title)}">
        <div class="bm-favicon">${this.faviconHtml(bm)}</div>
        <div class="bm-main">
          <div class="bm-title" data-action="open">${App.escapeHtml(bm.title)}</div>
          <div class="bm-url">${App.escapeHtml(detail)}</div>
        </div>
        <div class="bm-actions">
          <button class="bm-btn" data-action="edit" title="编辑">✎</button>
          <button class="bm-btn danger" data-action="delete" title="删除">✕</button>
        </div>
      </div>
    `;
  },

  bindGroupEvents() {
    document.querySelectorAll('#bookmarkPanel .group-head').forEach(head => {
      head.addEventListener('click', () => {
        const card = head.parentElement;
        const group = this.groups[Number(card.dataset.idx)];
        const key = `${this.viewMode}:${group.key || group.name}`;
        const wasExpanded = !card.classList.contains('collapsed');
        const scrollBody = card.closest('.bp-body');
        const beforeTop = head.getBoundingClientRect().top;
        const openCard = card.parentElement.querySelector('.group-card:not(.collapsed)');
        if (openCard && openCard !== card) {
          openCard.classList.add('collapsed');
          openCard.querySelector('.group-head').setAttribute('aria-expanded', 'false');
          openCard.querySelector('.group-body').innerHTML = '';
        }
        card.classList.toggle('collapsed', wasExpanded);
        head.setAttribute('aria-expanded', String(!wasExpanded));
        card.querySelector('.group-body').innerHTML = wasExpanded
          ? ''
          : group.bookmarks.map(bm => this.renderItem(bm)).join('');
        this.expandedGroupKey = wasExpanded ? null : key;
        if (scrollBody) {
          // 上方分组收起后，抵消布局变化，避免刚点的标题跳出视野。
          scrollBody.scrollTop += head.getBoundingClientRect().top - beforeTop;
          const viewport = scrollBody.getBoundingClientRect();
          const heading = head.getBoundingClientRect();
          if (heading.top < viewport.top) scrollBody.scrollTop += heading.top - viewport.top;
          else if (heading.bottom > viewport.bottom) scrollBody.scrollTop += heading.bottom - viewport.bottom;
        }
      });
    });
  },

  bindItemEvents() {
    const container = document.getElementById('bookmarkGroups');
    if (!container) return;
    container.addEventListener('click', (e) => {
      const action = e.target.closest('[data-action]');
      const item = action?.closest('.bookmark-item');
      if (!item) return;
      if (action.dataset.action === 'open') this.openBookmark(item.dataset.url);
      else if (action.dataset.action === 'edit') this.openEdit(item.dataset.id);
      else if (action.dataset.action === 'delete') this.deleteOne(item.dataset.id, item.dataset.title);
    });
    container.addEventListener('contextmenu', (e) => {
      const item = e.target.closest('.bookmark-item');
      if (!item) return;
      e.preventDefault();
      const { id, url, title } = item.dataset;
      App.showContextMenu(e.clientX, e.clientY, [
        { label: '打开', icon: '↗', onClick: () => this.openBookmark(url) },
        { label: '在新标签打开', icon: '⊕', onClick: () => this.openBookmark(url, true) },
        { divider: true },
        { label: '编辑', icon: '✎', onClick: () => this.openEdit(id) },
        { divider: true },
        { label: '删除', icon: '✕', danger: true, onClick: () => this.deleteOne(id, title) },
        { label: '复制 URL', icon: '⎘', onClick: () => this.copyUrl(url) }
      ]);
    });
  },
  // ============== 搜索建议 ==============
  bindSearch() {
    const input = document.getElementById('bookmarkSearch');
    const clear = document.getElementById('bmSearchClear');
    const suggest = document.getElementById('bmSuggest');
    if (!input) return;
    let timer = null;
    let activeIdx = -1; // 键盘导航当前高亮项
    let keyboardSelection = false;
    let currentMatches = [];

    const renderSuggest = (matches) => {
      currentMatches = matches;
      if (!matches.length) {
        suggest.classList.remove('show');
        suggest.innerHTML = '';
        return;
      }
      const max = 8; // 最多显示 8 项
      const show = matches.slice(0, max);
      const items = show.map((bm, i) => `
        <div class="bm-suggest-item${i === activeIdx ? ' active' : ''}" data-idx="${i}" data-url="${App.escapeHtml(bm.url)}">
          <div class="bs-favicon">${this.faviconHtml(bm)}</div>
          <div class="bs-main">
            <div class="bs-title">${App.escapeHtml(bm.title)}</div>
            <div class="bs-url">${App.escapeHtml(this.hostOf(bm.url))}</div>
          </div>
          <span class="bs-folder">${App.escapeHtml(bm.folderName || '未分类')}</span>
        </div>
      `).join('');
      const more = matches.length > max
        ? `<div class="bm-suggest-foot">还有 <span>${matches.length - max}</span> 个匹配，回车查看全部</div>`
        : `<div class="bm-suggest-foot">共 <span>${matches.length}</span> 个匹配</div>`;
      suggest.innerHTML = `<div class="bm-suggest-head">书签匹配</div>${items}${more}`;
      suggest.classList.add('show');

      // 绑定点击
      suggest.querySelectorAll('.bm-suggest-item').forEach(el => {
        el.addEventListener('click', () => {
          if (el.dataset.url) {
            this.openBookmark(el.dataset.url, true);
            this.hideSuggest(suggest, input);
          }
        });
        el.addEventListener('mouseenter', () => {
          activeIdx = parseInt(el.dataset.idx, 10);
          keyboardSelection = false;
          this.highlightItem(suggest, activeIdx);
        });
      });
    };

    this.hideSuggest = (suggestEl, inputEl) => {
      suggestEl.classList.remove('show');
      inputEl.blur();
    };
    this.highlightItem = (suggestEl, idx) => {
      suggestEl.querySelectorAll('.bm-suggest-item').forEach((el, i) => {
        el.classList.toggle('active', i === idx);
      });
    };

    const commitQuery = (val) => {
      const keyword = val.toLowerCase();
      if (keyword !== this.searchKeyword) {
        this.searchKeyword = keyword;
        this.expandedGroupKey = null;
        this.searchAutoExpand = Boolean(keyword);
        this.panelRendered = false;
      }
      const matches = keyword ? this.filterByKeyword(this.flatBookmarks) : [];
      activeIdx = -1;
      keyboardSelection = false;
      renderSuggest(matches);
      if (this.panelOpen) this.render();
    };

    // 防抖：120ms 内连续输入只跑一次；回车时立即提交最新输入。
    const scheduleSuggest = (val) => {
      clearTimeout(timer);
      timer = setTimeout(() => commitQuery(val), 120);
    };

    // 输入法组合期间不重建建议列表（同主搜索框：组合中改 DOM 会拖慢输入法）
    let composing = false;
    input.addEventListener('compositionstart', () => {
      composing = true;
      clearTimeout(timer);
    });
    input.addEventListener('compositionend', () => {
      composing = false;
      scheduleSuggest(input.value.trim());
    });

    input.addEventListener('input', (e) => {
      const val = input.value.trim();
      clear.style.display = val ? 'grid' : 'none';
      if (composing || (e && e.isComposing)) return;
      scheduleSuggest(val);
    });

    // 键盘导航
    input.addEventListener('keydown', (e) => {
      if (composing || e.isComposing) return;
      if (e.key === 'Enter') {
        const keyword = input.value.trim().toLowerCase();
        if (keyword !== this.searchKeyword) {
          clearTimeout(timer);
          commitQuery(keyword);
        }
        if (!currentMatches.length) return;
        e.preventDefault();
        if (keyboardSelection && activeIdx >= 0 && currentMatches[activeIdx]) {
          this.openBookmark(currentMatches[activeIdx].url, true);
        } else {
          this.openPanel();
        }
        this.hideSuggest(suggest, input);
        return;
      }
      if (!suggest.classList.contains('show')) return;
      const visible = Math.min(currentMatches.length, 8);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (visible) {
          keyboardSelection = true;
          activeIdx = (activeIdx + 1) % visible;
          this.highlightItem(suggest, activeIdx);
          const el = suggest.querySelector(`.bm-suggest-item[data-idx="${activeIdx}"]`);
          if (el) el.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (visible) {
          keyboardSelection = true;
          activeIdx = activeIdx < 0 ? visible - 1 : (activeIdx - 1 + visible) % visible;
          this.highlightItem(suggest, activeIdx);
          const el = suggest.querySelector(`.bm-suggest-item[data-idx="${activeIdx}"]`);
          if (el) el.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'Escape') {
        this.hideSuggest(suggest, input);
      }
    });

    // 失焦时延迟关闭（让 click 先触发）
    input.addEventListener('blur', () => {
      setTimeout(() => { suggest.classList.remove('show'); }, 200);
    });
    input.addEventListener('focus', () => {
      // 关闭搜索历史与引擎下拉
      if (typeof Search !== 'undefined') {
        Search.hideHistory();
        const enginePopover = document.getElementById('enginePopover');
        if (enginePopover) enginePopover.classList.remove('show');
      }
      if (input.value.trim() && currentMatches.length) {
        suggest.classList.add('show');
      }
    });

    if (clear) {
      clear.addEventListener('click', () => {
        input.value = '';
        this.searchKeyword = '';
        this.expandedGroupKey = null;
        this.searchAutoExpand = false;
        this.panelRendered = false;
        clear.style.display = 'none';
        renderSuggest([]);
        if (this.panelOpen) this.render();
        input.focus();
      });
    }

    // 点击页面其他位置关闭下拉
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#bmSearchWrap')) {
        suggest.classList.remove('show');
      }
    });
  },
  // ============== Favicon（安全渲染） ==============
  getFaviconUrl(url) {
    return chrome.runtime.getURL('/_favicon/?pageUrl=' + encodeURIComponent(url) + '&size=32');
  },

  // 根据字符串生成稳定的伪随机色（HSL，柔和不刺眼）
  colorForString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360;
    const s = 55 + (h % 15);        // 55-70 饱和度
    const l = 60 + ((h >> 3) % 10); // 60-70 亮度
    return `hsl(${h}, ${s}%, ${l}%)`;
  },

  // 首字母占位符（DOM 安全拼接，文本节点渲染不经过 HTML 解析）
  placeholderHtml(title) {
    const ch = (title.trim().charAt(0) || '?').toUpperCase();
    return `<span class="bm-placeholder" style="background:${this.colorForString(title)}">${App.escapeHtml(ch)}</span>`;
  },

  faviconHtml(bm) {
    const title = bm.title || '?';
    if (!this.faviconAllowed) return this.placeholderHtml(title);
    // 加载失败由全局委托替换为首字母占位符（不再内联 onerror，避免注入风险）
    return `<img class="bm-fav" src="${this.getFaviconUrl(bm.url)}" alt="" data-title="${App.escapeHtml(title)}">`;
  },

  // error 事件不冒泡，用捕获阶段委托统一处理所有 favicon 加载失败
  bindFaviconErrorDelegate() {
    document.addEventListener('error', (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !img.classList.contains('bm-fav')) return;
      const title = img.dataset.title || '?';
      const span = document.createElement('span');
      span.className = 'bm-placeholder';
      span.style.background = this.colorForString(title);
      span.textContent = (title.trim().charAt(0) || '?').toUpperCase();
      img.replaceWith(span);
    }, true);
  },

  hostOf(url) {
    try { return new URL(url).hostname; } catch { return url; }
  },

  // ============== 操作 ==============
  openBookmark(url, newTab = true) {
    if (newTab) chrome.tabs.create({ url });
    else window.location.href = url;
  },

  copyUrl(url) {
    navigator.clipboard.writeText(url).then(() => App.toast('链接已复制', 'ok'));
  },

  // ============== 编辑 / 删除 ==============
  openEdit(id) {
    const target = this.flatBookmarks.find(b => b.id === id);
    if (!target) return;
    document.getElementById('editTitle').value = target.title;
    document.getElementById('editUrl').value = target.url;

    // 分类下拉：现有文件夹 + 新建
    const folderNames = [...new Set(this.flatBookmarks.map(bm => bm.folderName || '未分类'))].sort();
    const sel = document.getElementById('editFolder');
    sel.innerHTML = folderNames.map(name =>
      `<option value="${App.escapeHtml(name)}"${name === target.folderName ? ' selected' : ''}>${App.escapeHtml(name)}</option>`
    ).join('') + `<option value="__new__">+ 新建分类...</option>`;
    sel.dataset.original = target.folderName || '未分类';

    document.getElementById('editModal').style.display = 'grid';
    document.getElementById('editModal').dataset.id = id;
  },

  closeEdit() {
    const modal = document.getElementById('editModal');
    if (modal) modal.style.display = 'none';
  },

  bindEditModal() {
    const modal = document.getElementById('editModal');
    if (!modal) return;
    const close = () => this.closeEdit();
    document.getElementById('modalClose').addEventListener('click', close);
    document.getElementById('cancelEdit').addEventListener('click', close);
    modal.addEventListener('click', (e) => {
      if (e.target.id === 'editModal') close();
    });
    document.getElementById('saveEdit').addEventListener('click', () => this.saveEdit());
    // 选择"新建分类"时询问名称
    document.getElementById('editFolder').addEventListener('change', (e) => {
      if (e.target.value === '__new__') {
        const name = prompt('请输入新分类名称：');
        if (!name) { e.target.value = e.target.dataset.original || ''; return; }
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        opt.selected = true;
        e.target.insertBefore(opt, e.target.querySelector('[value="__new__"]'));
      }
    });
  },

  async saveEdit() {
    const modal = document.getElementById('editModal');
    const id = modal.dataset.id;
    const title = document.getElementById('editTitle').value.trim();
    let url = document.getElementById('editUrl').value.trim();
    const folderSel = document.getElementById('editFolder');
    const folder = folderSel.value;
    if (!title || !url) { App.toast('名称和 URL 不能为空', 'err'); return; }
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;

    await new Promise(resolve => chrome.bookmarks.update(id, { title, url }, resolve));

    const original = folderSel.dataset.original;
    if (folder !== original) {
      const targetFolderId = await this.findOrCreateFolder(folder);
      if (targetFolderId) {
        await new Promise(resolve => chrome.bookmarks.move(id, { parentId: targetFolderId }, resolve));
      }
    }
    this.closeEdit();
    App.toast('已保存好你的修改', 'ok');
  },

  // 查找同名文件夹，不存在则在"其他书签"下创建，返回其 id
  findOrCreateFolder(name) {
    return new Promise((resolve) => {
      let foundId = null;
      const walk = (node) => {
        if (foundId) return;
        if (!node.url && node.title === name) { foundId = node.id; return; }
        (node.children || []).forEach(walk);
      };
      this.tree.forEach(walk);
      if (foundId) { resolve(foundId); return; }

      const children = (this.tree[0] && this.tree[0].children) || [];
      const other = children.find(c => c.title === '其他书签' || c.title === 'Other Bookmarks')
                   || children[children.length - 1];
      if (!other) { resolve(null); return; }
      chrome.bookmarks.create({ parentId: other.id, title: name }, (node) => {
        if (chrome.runtime.lastError) {
          console.warn('[书签] 创建分类失败:', chrome.runtime.lastError.message);
          resolve(null);
          return;
        }
        resolve(node ? node.id : null);
      });
    });
  },

  deleteOne(id, title) {
    if (!confirm(`确定移除书签「${title}」吗？`)) return;
    chrome.bookmarks.remove(id, () => {
      App.toast('已移除', 'ok');
    });
  }
};
