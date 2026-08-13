// 书签管理
const Bookmarks = {
  tree: [],          // 原始书签树
  groups: [],        // 当前展示的分组 [{ name, key?, bookmarks: [...] }]
  flatBookmarks: [], // 所有书签平铺列表
  statusMap: {},     // url -> 'ok' | 'err' | 'testing'
  viewMode: 'folder', // 'folder' | 'smart'
  searchKeyword: '',  // 搜索关键字

  // 智能分类颜色映射（统一绿青冷色调，护眼）
  smartColors: {
    ai: '#7db9a8',
    dev: '#4fd8ff',
    video: '#8aa8b8',
    social: '#a8c4b0',
    shopping: '#8fb8a0',
    news: '#6ed4ff',
    finance: '#5cffaf',
    productivity: '#9aa7ff',
    learning: '#7db9a8',
    cloud: '#7ee2ff',
    search: '#a0a0a0',
    other: '#6e779b'
  },

  async init() {
    this.statusMap = await Storage.getStatusMap();
    // 清理历史误报的失效状态（之前 service worker 通信失败导致的误判）
    // 让这些书签恢复为未测状态，避免一直显示红色
    let cleaned = false;
    Object.keys(this.statusMap).forEach(url => {
      if (this.statusMap[url] === 'err') {
        delete this.statusMap[url];
        cleaned = true;
      }
    });
    if (cleaned) {
      await Storage.setStatusMap(this.statusMap);
    }
    this.viewMode = await Storage.getSetting('bookmark_view_mode', 'folder');
    // 同步视图按钮状态
    const viewSwitch = document.getElementById('viewSwitch');
    if (viewSwitch) {
      viewSwitch.querySelectorAll('.view-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.mode === this.viewMode);
      });
    }
    this.bindSearch();
    this.load();
    // 监听书签变更
    chrome.bookmarks.onCreated.addListener(() => this.load());
    chrome.bookmarks.onRemoved.addListener(() => this.load());
    chrome.bookmarks.onChanged.addListener(() => this.load());
    chrome.bookmarks.onMoved.addListener(() => this.load());
  },

  // 绑定搜索框
  bindSearch() {
    const input = document.getElementById('bookmarkSearch');
    const clear = document.getElementById('bmSearchClear');
    const suggest = document.getElementById('bmSuggest');
    if (!input) return;
    let timer = null;
    let activeIdx = -1; // 键盘导航当前高亮项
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
      const items = show.map((bm, i) => {
        const title = this.escape(bm.title);
        const host = this.escape(this.hostOf(bm.url));
        const folder = this.escape(bm.folderName || '未分类');
        const favHtml = this.faviconHtml(bm);
        return `
          <div class="bm-suggest-item${i === activeIdx ? ' active' : ''}" data-idx="${i}" data-url="${this.escape(bm.url)}">
            <div class="bs-favicon">
              ${favHtml}
            </div>
            <div class="bs-main">
              <div class="bs-title">${title}</div>
              <div class="bs-url">${host}</div>
            </div>
            <span class="bs-folder">${folder}</span>
          </div>
        `;
      }).join('');
      const more = matches.length > max
        ? `<div class="bm-suggest-foot">还有 <span>${matches.length - max}</span> 个匹配，回车查看全部</div>`
        : `<div class="bm-suggest-foot">共 <span>${matches.length}</span> 个匹配</div>`;
      suggest.innerHTML = `<div class="bm-suggest-head">书签匹配</div>${items}${more}`;
      suggest.classList.add('show');

      // 绑定点击
      suggest.querySelectorAll('.bm-suggest-item').forEach(el => {
        el.addEventListener('click', () => {
          const url = el.dataset.url;
          if (url) {
            this.openBookmark(url, true);
            this.hideSuggest(suggest, input);
          }
        });
        el.addEventListener('mouseenter', () => {
          const idx = parseInt(el.dataset.idx, 10);
          activeIdx = idx;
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

    input.addEventListener('input', () => {
      clearTimeout(timer);
      const val = input.value.trim();
      clear.style.display = val ? 'grid' : 'none';
      timer = setTimeout(() => {
        this.searchKeyword = val.toLowerCase();
        // 同时过滤下拉建议
        if (val) {
          const matches = this.flatBookmarks.filter(bm => {
            const title = (bm.title || '').toLowerCase();
            const url = (bm.url || '').toLowerCase();
            return title.includes(this.searchKeyword) || url.includes(this.searchKeyword);
          });
          activeIdx = matches.length ? 0 : -1;
          renderSuggest(matches);
        } else {
          renderSuggest([]);
        }
        this.render();
        this.updateStats();
      }, 120);
    });

    // 键盘导航
    input.addEventListener('keydown', (e) => {
      if (!suggest.classList.contains('show')) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (currentMatches.length) {
          activeIdx = (activeIdx + 1) % Math.min(currentMatches.length, 8);
          this.highlightItem(suggest, activeIdx);
          // 滚动到可视
          const el = suggest.querySelector(`.bm-suggest-item[data-idx="${activeIdx}"]`);
          if (el) el.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (currentMatches.length) {
          activeIdx = (activeIdx - 1 + Math.min(currentMatches.length, 8)) % Math.min(currentMatches.length, 8);
          this.highlightItem(suggest, activeIdx);
          const el = suggest.querySelector(`.bm-suggest-item[data-idx="${activeIdx}"]`);
          if (el) el.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'Enter') {
        // 优先打开高亮项
        if (activeIdx >= 0 && currentMatches[activeIdx]) {
          e.preventDefault();
          this.openBookmark(currentMatches[activeIdx].url, true);
          this.hideSuggest(suggest, input);
        }
      } else if (e.key === 'Escape') {
        this.hideSuggest(suggest, input);
      }
    });

    // 失焦时延迟关闭（让 click 先触发）
    input.addEventListener('blur', () => {
      setTimeout(() => {
        suggest.classList.remove('show');
      }, 200);
    });
    input.addEventListener('focus', () => {
      // 关闭搜索历史下拉框
      if (window.Search) {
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
        clear.style.display = 'none';
        renderSuggest([]);
        this.render();
        this.updateStats();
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

  // 过滤书签：根据关键字过滤
  filterByKeyword(groups) {
    if (!this.searchKeyword) return groups;
    const kw = this.searchKeyword;
    const result = [];
    groups.forEach(g => {
      const matched = g.bookmarks.filter(bm => {
        const title = (bm.title || '').toLowerCase();
        const url = (bm.url || '').toLowerCase();
        return title.includes(kw) || url.includes(kw);
      });
      if (matched.length > 0) {
        result.push({ ...g, bookmarks: matched });
      }
    });
    return result;
  },

  load() {
    try {
      chrome.bookmarks.getTree((tree) => {
        if (chrome.runtime.lastError) {
          console.error('[书签] getTree 错误:', chrome.runtime.lastError);
          document.body.classList.add('loaded');
          return;
        }
        this.tree = tree || [];
        this.flatBookmarks = [];
        this.groups = [];

        // 收集所有书签（平铺）—— 搜索功能需要这些数据
        const roots = (tree[0] && tree[0].children) || [];
        roots.forEach(root => this.collectBookmarks(root));

        // 不再渲染书签列表，只保留搜索功能
        // 书签数据加载完成后，触发页面淡入
        if (!document.body.classList.contains('loaded')) {
          requestAnimationFrame(() => requestAnimationFrame(() => {
            document.body.classList.add('loaded');
          }));
        }
        console.info('[书签] 加载完成:', this.flatBookmarks.length, '个书签（仅搜索模式）');
      });
    } catch (e) {
      console.error('[书签] load 异常:', e);
      document.body.classList.add('loaded');
    }
  },

  // 平铺收集书签，保留原始文件夹信息
  collectBookmarks(node) {
    if (!node) return;
    if (node.url) {
      this.flatBookmarks.push({
        id: node.id,
        title: node.title || node.url,
        url: node.url,
        parentId: node.parentId,
        folderName: this.findFolderName(node.parentId)
      });
    } else if (node.children) {
      node.children.forEach(child => this.collectBookmarks(child));
    }
  },

  findFolderName(parentId) {
    let name = '未分类';
    const walk = (node) => {
      if (node.id === parentId && !node.url) {
        name = node.title || '未分类';
        return;
      }
      if (node.children) node.children.forEach(walk);
    };
    this.tree.forEach(walk);
    return name;
  },

  // 按原文件夹分组
  groupByFolder(bookmarks) {
    const map = {};
    bookmarks.forEach(bm => {
      const folder = bm.folderName || '未分类';
      if (!map[folder]) map[folder] = [];
      map[folder].push(bm);
    });
    return Object.keys(map).map(name => ({ name, bookmarks: map[name] }));
  },

  // 切换视图模式
  async setViewMode(mode) {
    if (mode === this.viewMode) return;
    this.viewMode = mode;
    await Storage.setSetting('bookmark_view_mode', mode);
    this.load();
  },

  // ============== 渲染 ==============
  render() {
    const container = document.getElementById('bookmarkGroups');
    const emptyTip = document.getElementById('emptyTip');
    if (!this.groups.length) {
      container.innerHTML = '';
      emptyTip.style.display = 'block';
      return;
    }
    emptyTip.style.display = 'none';

    // 应用搜索过滤
    const groups = this.filterByKeyword(this.groups);

    // 搜索无结果
    if (this.searchKeyword && groups.length === 0) {
      container.innerHTML = `<div class="bm-search-empty">未找到匹配「${this.escape(this.searchKeyword)}」的书签</div>`;
      return;
    }

    // 按书签数排序，多的在前
    groups.sort((a, b) => b.bookmarks.length - a.bookmarks.length);

    container.innerHTML = groups.map((g, idx) => {
      const items = g.bookmarks.map(bm => this.renderItem(bm)).join('');
      const meta = this.groupMeta(g);
      return `
        <div class="group-card" data-idx="${idx}" data-mode="${this.viewMode}">
          <div class="group-head">
            <div class="group-name">
              <span class="group-icon" style="background:${meta.gradient};color:${meta.iconColor}">${meta.icon}</span>
              <span>${g.name}</span>
              <span class="group-count">${g.bookmarks.length}</span>
            </div>
            <svg class="group-toggle" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </div>
          <div class="group-body">${items}</div>
        </div>
      `;
    }).join('');

    this.bindGroupEvents();
    this.bindItemEvents();
  },

  // 获取分组的图标和颜色
  groupMeta(g) {
    let icon, color;
    if (this.viewMode === 'smart' && g.key) {
      color = this.smartColors[g.key] || '#6e779b';
      icon = this.categoryIcon(g.key);
    } else {
      color = '#4fd8ff';
      icon = g.name.charAt(0).toUpperCase();
    }
    return {
      icon,
      gradient: `linear-gradient(135deg, ${color}, ${this.lighten(color, 40)})`,
      iconColor: '#0a0e1a'
    };
  },

  categoryIcon(key) {
    const map = {
      ai: 'AI', dev: '</>', video: '▶', social: '@', shopping: '購',
      news: 'N', finance: '$', productivity: '✓', learning: '✎',
      cloud: '☁', search: 'Q', other: '#'
    };
    return map[key] || key.charAt(0).toUpperCase();
  },

  // 简单颜色亮化
  lighten(hex, amount) {
    const num = parseInt(hex.replace('#', ''), 16);
    const r = Math.min(255, (num >> 16) + amount);
    const g = Math.min(255, ((num >> 8) & 0x00FF) + amount);
    const b = Math.min(255, (num & 0x0000FF) + amount);
    return `rgb(${r},${g},${b})`;
  },

  renderItem(bm) {
    const favHtml = this.faviconHtml(bm);
    const title = this.escape(bm.title);
    const host = this.escape(this.hostOf(bm.url));
    return `
      <div class="bookmark-item" data-id="${bm.id}" data-url="${this.escape(bm.url)}" data-title="${title}" data-parent="${bm.parentId}">
        <div class="bm-favicon">
          ${favHtml}
        </div>
        <div class="bm-main">
          <div class="bm-title" data-action="open">${title}</div>
          <div class="bm-url">${host}</div>
        </div>
        <div class="bm-actions">
          <button class="bm-btn" data-action="edit" title="编辑">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
          </button>
          <button class="bm-btn danger" data-action="delete" title="删除">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
          </button>
        </div>
      </div>
    `;
  },

  bindGroupEvents() {
    document.querySelectorAll('.group-head').forEach(head => {
      head.addEventListener('click', () => {
        head.parentElement.classList.toggle('collapsed');
      });
    });
  },

  bindItemEvents() {
    document.querySelectorAll('.bookmark-item').forEach(item => {
      const id = item.dataset.id;
      const titleEl = item.querySelector('[data-action="open"]');
      titleEl.addEventListener('click', () => this.openBookmark(item.dataset.url));
      item.querySelectorAll('.bm-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const action = btn.dataset.action;
          if (action === 'edit') this.openEdit(id);
          else if (action === 'delete') this.deleteOne(id, item.dataset.title);
        });
      });
      item.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        App.showContextMenu(e.clientX, e.clientY, [
          { label: '打开', icon: '↗', onClick: () => this.openBookmark(item.dataset.url) },
          { label: '在新标签打开', icon: '⊕', onClick: () => this.openBookmark(item.dataset.url, true) },
          { divider: true },
          { label: '编辑', icon: '✎', onClick: () => this.openEdit(id) },
          { divider: true },
          { label: '删除', icon: '✕', danger: true, onClick: () => this.deleteOne(id, item.dataset.title) },
          { label: '复制 URL', icon: '⎘', onClick: () => this.copyUrl(item.dataset.url) }
        ]);
      });
    });
  },

  // ============== 操作 ==============
  getFaviconUrl(url) {
    return chrome.runtime.getURL('/_favicon/?pageUrl=' + encodeURIComponent(url) + '&size=32');
  },

  // 根据字符串生成稳定的伪随机色（HSL，柔和不刺眼）
  colorForString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360;
    const s = 55 + (h % 15);      // 55-70 饱和度
    const l = 60 + ((h >> 3) % 10); // 60-70 亮度
    return `hsl(${h}, ${s}%, ${l}%)`;
  },

  // 生成首字母占位符 HTML（带随机色圆形背景）
  placeholderHtml(title) {
    const ch = (title || '?').trim().charAt(0).toUpperCase() || '?';
    const color = this.colorForString(title || '?');
    return `<span class="bm-placeholder" style="background:${color}">${ch}</span>`;
  },

  // 生成 favicon img 标签，失败时自动替换为首字母占位符
  faviconHtml(bm) {
    const faviconUrl = this.getFaviconUrl(bm.url);
    const ph = this.placeholderHtml(bm.title).replace(/"/g, '&quot;');
    return `<img src="${faviconUrl}" alt="" onerror="this.style.display='none';this.parentNode.innerHTML='${ph}'" />`;
  },

  hostOf(url) {
    try { return new URL(url).hostname; } catch { return url; }
  },

  escape(s) {
    if (!s) return '';
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  },

  openBookmark(url, newTab = true) {
    if (newTab) chrome.tabs.create({ url });
    else window.location.href = url;
  },

  copyUrl(url) {
    navigator.clipboard.writeText(url).then(() => App.toast('链接已复制', 'ok'));
  },

  // ============== 测试 ==============
  async testOne(id, url) {
    if (!url) return;
    this.updateStatus(url, 'testing');
    try {
      const res = await chrome.runtime.sendMessage({ type: 'TEST_URL', url });
      // 通信失败 / service worker 未响应时，res 为 undefined
      // 此时不能判定为失效，保持未测状态，避免误报
      if (!res) {
        this.updateStatus(url, 'untested');
        return;
      }
      const status = res.ok ? 'ok' : 'err';
      this.updateStatus(url, status);
      await this.persistStatus(url, status);
      if (status === 'err') App.toast(`这个链接暂时无法访问：${this.hostOf(url)}`, 'err');
    } catch (e) {
      // 通信异常（service worker 休眠/重启等）不能代表网站不可访问
      // 保持未测状态，避免误报
      this.updateStatus(url, 'untested');
    }
  },

  async testAll() {
    const all = [];
    this.groups.forEach(g => g.bookmarks.forEach(bm => all.push(bm)));
    if (!all.length) return;
    App.toast(`正在为 ${all.length} 个书签检查状态...`);
    const concurrency = 3; // 降低并发，避免 service worker 压力过大
    let idx = 0;
    const run = async () => {
      while (idx < all.length) {
        const bm = all[idx++];
        await this.testOne(bm.id, bm.url);
      }
    };
    await Promise.all(Array.from({ length: concurrency }, run));
    App.toast('书签状态检查完成', 'ok');
    this.updateStats();
  },

  updateStatus(url, status) {
    this.statusMap[url] = status;
    const item = document.querySelector(`.bookmark-item[data-url="${CSS.escape(url)}"]`);
    if (item) {
      const dot = item.querySelector('.bm-status');
      dot.classList.remove('ok', 'err', 'testing');
      if (status === 'ok') dot.classList.add('ok');
      else if (status === 'err') dot.classList.add('err');
      else if (status === 'testing') dot.classList.add('testing');
    }
    this.updateStats();
  },

  async persistStatus(url, status) {
    const map = await Storage.getStatusMap();
    map[url] = status;
    await Storage.setStatusMap(map);
  },

  // ============== 编辑 / 删除 ==============
  openEdit(id) {
    let target = null;
    for (const g of this.groups) {
      const found = g.bookmarks.find(b => b.id === id);
      if (found) { target = { ...found, folder: g.name }; break; }
    }
    if (!target) return;
    document.getElementById('editTitle').value = target.title;
    document.getElementById('editUrl').value = target.url;
    const sel = document.getElementById('editFolder');
    sel.innerHTML = this.groups.map(g =>
      `<option value="${this.escape(g.name)}"${g.name === target.folder ? ' selected' : ''}>${this.escape(g.name)}</option>`
    ).join('') + `<option value="__new__">+ 新建分类...</option>`;
    sel.dataset.original = target.folder;
    document.getElementById('editModal').style.display = 'grid';
    document.getElementById('editModal').dataset.id = id;
  },

  closeEdit() {
    document.getElementById('editModal').style.display = 'none';
  },

  async saveEdit() {
    const modal = document.getElementById('editModal');
    const id = modal.dataset.id;
    const title = document.getElementById('editTitle').value.trim();
    const url = document.getElementById('editUrl').value.trim();
    const folderSel = document.getElementById('editFolder');
    let folder = folderSel.value;
    if (folder === '__new__') {
      folder = prompt('请输入新分类名称：');
      if (!folder) return;
    }
    if (!title || !url) { App.toast('名称和 URL 不能为空', 'err'); return; }
    let normalizedUrl = url;
    if (!/^https?:\/\//i.test(normalizedUrl)) normalizedUrl = 'https://' + normalizedUrl;

    await new Promise(resolve => {
      chrome.bookmarks.update(id, { title, url: normalizedUrl }, resolve);
    });

    const original = folderSel.dataset.original;
    if (folder !== original) {
      let targetFolderNode = this.findOrCreateFolder(folder);
      if (targetFolderNode && targetFolderNode !== 'pending') {
        await new Promise(resolve => {
          chrome.bookmarks.move(id, { parentId: targetFolderNode }, resolve);
        });
      }
    }
    this.closeEdit();
    App.toast('已保存好你的修改', 'ok');
  },

  findOrCreateFolder(name) {
    let found = null;
    const walk = (node) => {
      if (found) return;
      if (node.title === name && !node.url) { found = node; return; }
      if (node.children) node.children.forEach(walk);
    };
    this.tree.forEach(walk);
    if (found) return found.id;
    const otherId = this.tree[0].children.find(c => c.title === '其他书签' || c.title === 'Other Bookmarks')?.id
                 || this.tree[0].children[0]?.id;
    if (!otherId) return null;
    chrome.bookmarks.create({ parentId: otherId, title: name });
    return 'pending';
  },

  deleteOne(id, title) {
    if (!confirm(`确定移除书签「${title}」吗？`)) return;
    chrome.bookmarks.remove(id, () => {
      App.toast('已移除', 'ok');
    });
  },

  // ============== 统计 / 控制 ==============
  updateStats() {
    // 统计功能已移除，保留空函数避免调用报错
  },

  toggleAll() {
    const cards = document.querySelectorAll('.group-card');
    const allCollapsed = Array.from(cards).every(c => c.classList.contains('collapsed'));
    cards.forEach(c => c.classList.toggle('collapsed', !allCollapsed));
  }
};
