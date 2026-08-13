// 主应用入口
const App = {
  init() {
    this.heroTitle();
    this.greeting();
    this.dailyQuote();
    this.initQuoteToggle();
    this.loadBackground();

    Search.init();
    AISearch.init();
    Bookmarks.init();

    // 编辑弹窗
    const modalClose = document.getElementById('modalClose');
    if (modalClose) modalClose.addEventListener('click', () => Bookmarks.closeEdit());
    const cancelEdit = document.getElementById('cancelEdit');
    if (cancelEdit) cancelEdit.addEventListener('click', () => Bookmarks.closeEdit());
    const saveEdit = document.getElementById('saveEdit');
    if (saveEdit) saveEdit.addEventListener('click', () => Bookmarks.saveEdit());
    const editModal = document.getElementById('editModal');
    if (editModal) {
      editModal.addEventListener('click', (e) => {
        if (e.target.id === 'editModal') Bookmarks.closeEdit();
      });
    }

    // 全局点击关闭右键菜单
    document.addEventListener('click', () => this.hideContextMenu());

    // ESC 关闭弹窗
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (Bookmarks.closeEdit) Bookmarks.closeEdit();
        this.hideContextMenu();
      }
    });

    // 诗词库管理
    this.initPoemManager();
    // 背景图导入导出
    this.initBgTransfer();
    // 启动时清理一次只有名句没有全文的记录
    this.cleanupUserPoems();

    // 保底：若书签加载异常导致 loaded 未触发，1.2s 后强制显示
    setTimeout(() => {
      if (!document.body.classList.contains('loaded')) {
        document.body.classList.add('loaded');
      }
    }, 1200);
  },

  // ============== 背景图片 ==============
  // 每次刷新随机选一张，本地保留 10 张，每天下载一张新图
  // 直接在前端 fetch + 存储，避开 service worker 休眠问题
  async loadBackground() {
    const el = document.getElementById('bgImage');
    if (!el) return;
    try {
      // 读取本地缓存的图片库
      const stored = await Storage.getAll(['bg_images', 'bg_last_fetch']);
      let images = (stored.bg_images && Array.isArray(stored.bg_images)) ? stored.bg_images : [];
      const lastFetch = stored.bg_last_fetch || '';
      const today = new Date().toISOString().slice(0, 10);

      if (images.length) {
        // 有缓存：先显示，绝不让网络请求阻塞背景（离线时下载最长挂 30s）
        this.showRandomBackground(images, el);
        // 今日首次 → 后台静默下载新图入库（下次刷新进入随机池）
        if (lastFetch !== today) {
          this.updateBackgrounds(images, today);
        } else if (images.length < 10) {
          this.supplementBackgrounds(images, today);
        }
        return;
      }

      // 无缓存：先亮内置兜底图，再尝试下载（离线时兜底图立刻可见）
      this.showBuiltinBackground(el);
      const newImg = await this.fetchOneBackground();
      if (newImg) {
        images.push(newImg);
        await Storage.setAll({ bg_images: images, bg_last_fetch: today });
        this.supplementBackgrounds(images, today);
        this.showRandomBackground(images, el);
      }
    } catch (e) {
      console.warn('[背景] 加载异常:', e);
    }
  },

  // 随机展示一张缓存背景；图片损坏时自动剔除并重试，全部损坏回退内置背景
  showRandomBackground(images, el) {
    if (!images.length) { this.showBuiltinBackground(el); return; }
    const idx = Math.floor(Math.random() * images.length);
    const img = images[idx];
    const tmp = new Image();
    tmp.onload = async () => {
      el.style.backgroundImage = `url("${img}")`;
      el.classList.add('loaded');
      // 按区域计算亮度：顶栏、中部、底部独立判断
      const regions = await this.getImageRegionalBrightness(tmp);
      document.documentElement.dataset.bgTop = regions.top > 0.5 ? 'light' : 'dark';
      document.documentElement.dataset.bgMid = regions.mid > 0.5 ? 'light' : 'dark';
      document.documentElement.dataset.bgBot = regions.bot > 0.5 ? 'light' : 'dark';
      // 整体主题（用于全局变量）：取中部为代表
      document.documentElement.dataset.bg = regions.mid > 0.5 ? 'light' : 'dark';
      console.info('[背景] 亮度: 顶%.2f 中%.2f 底%.2f → %s/%s/%s',
        regions.top, regions.mid, regions.bot,
        document.documentElement.dataset.bgTop,
        document.documentElement.dataset.bgMid,
        document.documentElement.dataset.bgBot);
    };
    tmp.onerror = async () => {
      console.warn('[背景] 图片数据损坏，剔除后重试（剩余', images.length - 1, '张）');
      images.splice(idx, 1);
      await Storage.setAll({ bg_images: images });
      this.showRandomBackground(images, el);
    };
    tmp.src = img;
  },

  // 内置兜底背景（离线且无缓存时）
  showBuiltinBackground(el) {
    console.warn('[背景] 无可用缓存，使用内置默认背景');
    const builtins = ['images/bg1.jpg', 'images/bg2.jpg', 'images/bg3.jpg'];
    const fallback = builtins[Math.floor(Math.random() * builtins.length)];
    const tmp = new Image();
    tmp.onload = async () => {
      el.style.backgroundImage = `url("${fallback}")`;
      el.classList.add('loaded');
      const regions = await this.getImageRegionalBrightness(tmp);
      document.documentElement.dataset.bgTop = regions.top > 0.5 ? 'light' : 'dark';
      document.documentElement.dataset.bgMid = regions.mid > 0.5 ? 'light' : 'dark';
      document.documentElement.dataset.bgBot = regions.bot > 0.5 ? 'light' : 'dark';
      document.documentElement.dataset.bg = regions.mid > 0.5 ? 'light' : 'dark';
      console.info('[背景] 使用内置默认:', fallback, '亮度:', regions);
    };
    tmp.src = fallback;
  },

  // 后台静默更新：下载今日新图入库，不阻塞当前显示
  async updateBackgrounds(images, today) {
    try {
      console.log('[背景] 后台下载今日新图...');
      const newImg = await this.fetchOneBackground();
      if (!newImg) return;
      images.push(newImg);
      if (images.length > 10) images = images.slice(images.length - 10);
      await Storage.setAll({ bg_images: images, bg_last_fetch: today });
      console.log('[背景] 今日新图已入库，共', images.length, '张');
      if (images.length < 10) this.supplementBackgrounds(images, today);
    } catch (e) {
      console.warn('[背景] 后台更新失败:', e);
    }
  },

  // 后台补充图片到 10 张（不阻塞显示）
  async supplementBackgrounds(images, today) {
    while (images.length < 10) {
      try {
        const img = await this.fetchOneBackground();
        if (!img) break;
        images.push(img);
        await Storage.setAll({ bg_images: images, bg_last_fetch: today });
        console.log('[背景] 补充至', images.length, '张');
      } catch (e) {
        console.warn('[背景] 补充失败:', e);
        break;
      }
    }
  },

  // 下载单张背景图（前端 fetch，Picsum 随机图）
  async fetchOneBackground() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('timeout')), 30000);
    try {
      const seed = Math.floor(Math.random() * 100000);
      const url = `https://picsum.photos/seed/${seed}/1920/1080`;
      const res = await fetch(url, {
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'follow'
      });
      clearTimeout(timer);
      if (!res.ok) { console.warn('[背景] Picsum 返回:', res.status); return null; }
      const blob = await res.blob();
      if (blob.size > 3 * 1024 * 1024) {
        console.warn('[背景] 图片过大:', (blob.size / 1024 / 1024).toFixed(1), 'MB');
        return null;
      }
      const base64 = await this.blobToBase64(blob);
      console.log('[背景] 下载成功:', (blob.size / 1024).toFixed(0), 'KB');
      return base64;
    } catch (err) {
      clearTimeout(timer);
      console.warn('[背景] 下载异常:', err && err.message);
      return null;
    }
  },

  // Blob 转 base64
  blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  },

  // 按区域计算已加载 Image 的亮度
  // 返回 { top, mid, bot }，每个值 0=纯黑, 1=纯白
  // 分别对应页面顶栏区、中部搜索框区、底部诗句区
  getImageRegionalBrightness(img) {
    return new Promise((resolve) => {
      try {
        if (!img || !img.complete) { resolve({ top: 0.5, mid: 0.5, bot: 0.5 }); return; }
        const canvas = document.createElement('canvas');
        const w = 60, h = 60;
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const fullData = ctx.getImageData(0, 0, w, h).data;
        // 将图片分为上中下三段
        const bandHeight = Math.floor(h / 3);
        const calcBand = (yStart, yEnd) => {
          let total = 0, count = 0;
          for (let y = yStart; y < yEnd; y++) {
            for (let x = 0; x < w; x++) {
              const i = (y * w + x) * 4;
              total += (0.299 * fullData[i] + 0.587 * fullData[i + 1] + 0.114 * fullData[i + 2]) / 255;
              count++;
            }
          }
          return count ? total / count : 0.5;
        };
        resolve({
          top: calcBand(0, bandHeight),
          mid: calcBand(bandHeight, bandHeight * 2),
          bot: calcBand(bandHeight * 2, h)
        });
      } catch (e) {
        console.warn('[背景] 区域亮度计算失败:', e && e.message);
        resolve({ top: 0.5, mid: 0.5, bot: 0.5 });
      }
    });
  },

  // 随机选取一句诗意标题（每次刷新切换）
  heroTitle() {
    const titles = [
      '今日，愿你有光',
      '愿你心有归处',
      '岁月静好，浅笑安然',
      '愿你被这世界温柔以待',
      '山高水长，来日方长',
      '愿你眼里有星辰',
      '人间值得，未来可期',
      '愿你温柔，且有力量',
      '山河无恙，岁月无忧',
      '愿你成为自己的光'
    ];
    const idx = Math.floor(Math.random() * titles.length);
    const el = document.querySelector('.hero-title .gradient-text');
    if (el) el.textContent = titles[idx];
  },

  greeting() {
    const el = document.getElementById('greeting');
    if (el) el.textContent = '';
  },

  async dailyQuote() {
    // 读取本地诗词库：用户自定义库 + 内置默认库（合并，不替换）
    let userPoems = [];
    try {
      const stored = await Storage.getAll('user_poems');
      userPoems = (stored.user_poems && Array.isArray(stored.user_poems)) ? stored.user_poems : [];
    } catch (e) { console.warn('[诗词] 读取用户库失败:', e); }
    const defaultPoems = window.POEMS || [];
    // 合并：用户库 + 默认库（用户库排前面，便于优先展示新获取的诗）
    const localPool = [...userPoems, ...defaultPoems];
    console.info('[诗词] dailyQuote 启动, online =', navigator.onLine,
      '用户库:', userPoems.length, '默认库:', defaultPoems.length, '合计:', localPool.length);

    // 立即从合并库展示一首（用时分秒作种子，避免每次都选第一首）
    if (localPool.length > 0) {
      const now = new Date();
      const seed = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
      const idx = seed % localPool.length;
      this.renderPoem(localPool[idx]);
    } else {
      console.warn('[诗词] 本地库为空，无法展示');
    }

    // 在线时后台获取一首新诗入库（不阻塞展示）
    if (navigator.onLine) {
      console.info('[诗词] 开始在线获取...');
      this.fetchOnlinePoem().then(async (online) => {
        console.info('[诗词] 在线获取结果:', online);
        if (!online) return;
        // 校验是否有全文，且全文长度大于名句（避免只有一句的污染库）
        if (!online.full || online.full.length <= online.excerpt.length + 5) {
          console.warn('[诗词] 全文长度不足，不入库:', online.full, 'vs', online.excerpt);
          return;
        }
        // 按 title + author 去重（同时检查用户库与默认库）
        const fresh = await Storage.getAll('user_poems');
        const cur = (fresh.user_poems && Array.isArray(fresh.user_poems)) ? fresh.user_poems : [];
        const exists = [...cur, ...defaultPoems].some(p =>
          p.title === online.title && p.author === online.author
        );
        if (exists) { console.info('[诗词] 已存在，不入库'); return; }
        const merged = [online, ...cur].slice(0, 500);
        await Storage.setAll({ user_poems: merged });
        console.info('[诗词] 已入库，用户库:', merged.length, '合计:', merged.length + defaultPoems.length);
        // 用新获取的诗替换当前展示
        this.renderPoem(online);
      }).catch((err) => { console.warn('[诗词] 后台获取异常:', err); });
    }
  },

  // 渲染一首诗词到页面
  renderPoem(p) {
    const root = document.getElementById('dailyQuote');
    if (!root) return;
    root.querySelector('.quote-text').textContent = p.excerpt || '';
    root.querySelector('.quote-title').textContent = `《${p.title || '佚名'}》`;
    root.querySelector('.quote-author').textContent = p.author || '';
    const fullEl = root.querySelector('.quote-full');
    fullEl.innerHTML = this.formatPoem(p.full || p.excerpt || '');
    root.classList.remove('expanded');
  },

  // 向 background 发送 FETCH_POEM 消息，带一次重试
  // 解决 service worker 首次唤醒时端口提前关闭的问题
  sendFetchPoemMsg() {
    return new Promise((resolve) => {
      let retried = false;
      const send = () => {
        try {
          chrome.runtime.sendMessage({ type: 'FETCH_POEM' }, (response) => {
            const err = chrome.runtime.lastError;
            if (err) {
              // 打印真实错误信息（lastError 是对象，直接拼接会显示 [object Object]）
              const msg = (err && err.message) ? err.message : String(err);
              console.warn('[诗词] sendMessage lastError:', msg);
              // 端口关闭错误时重试一次（service worker 刚唤醒的典型场景）
              if (!retried && /port closed|before a response/i.test(msg)) {
                retried = true;
                console.info('[诗词] 端口提前关闭，300ms 后重试...');
                setTimeout(send, 300);
                return;
              }
              resolve(null);
              return;
            }
            resolve(response);
          });
        } catch (e) {
          console.warn('[诗词] sendMessage 异常:', e);
          if (!retried) {
            retried = true;
            setTimeout(send, 300);
            return;
          }
          resolve(null);
        }
      };
      send();
    });
  },

  // 从互联网获取一首诗词（通过 background service worker 中转，规避 CORS）
  // 返回 { title, author, excerpt, full } 或 null
  async fetchOnlinePoem() {
    try {
      const resp = await this.sendFetchPoemMsg();
      console.info('[诗词] background 响应:', resp);
      if (!resp || !resp.ok || !resp.data || !resp.data.origin) {
        const errInfo = resp && resp.error ? resp.error
          : (resp ? `ok=${resp.ok}, data=${!!resp.data}` : 'null response');
        console.warn('[诗词] 响应无效:', errInfo);
        return null;
      }
      const data = resp.data;
      const origin = data.origin;
      const title = (origin.title || '').trim() || '佚名';
      const dynasty = (origin.dynasty || '').trim();
      const authorName = (origin.author || '').trim() || '佚名';
      const author = dynasty ? `${dynasty}·${authorName}` : authorName;

      // excerpt 优先用 API 返回的名句
      const excerpt = (data.content || '').trim()
        || (origin.matchContents && origin.matchContents[0] && origin.matchContents[0].trim())
        || '';

      // full 用 content 数组拼接成全文（API 返回的字段是 origin.content，不是 contents）
      let full = '';
      if (Array.isArray(origin.content) && origin.content.length) {
        full = origin.content.map(s => s.trim()).filter(Boolean).join('');
      } else if (typeof origin.content === 'string') {
        full = origin.content.trim();
      }
      if (!full) full = excerpt;
      if (!excerpt) return null;
      console.info('[诗词] 获取成功:', title, author, '全文长度:', full.length);
      return { title, author, excerpt, full };
    } catch (e) {
      console.warn('[诗词] 获取异常:', e);
      return null;
    }
  },

  initQuoteToggle() {
    const root = document.getElementById('dailyQuote');
    const backdrop = document.getElementById('quoteBackdrop');
    if (!root) return;
    // 点击诗句：展开（仅在未展开时）
    root.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!root.classList.contains('expanded')) {
        root.classList.add('expanded');
        if (backdrop) {
          backdrop.style.display = 'block';
          // 强制重排后设置 opacity 触发动画
          requestAnimationFrame(() => { backdrop.style.opacity = '1'; });
        }
      }
    });
    // 点击遮罩（诗句边框之外）：收起
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        e.stopPropagation();
        root.classList.remove('expanded');
        backdrop.style.opacity = '0';
        setTimeout(() => { backdrop.style.display = 'none'; }, 400);
      });
    }
    // ESC 收起
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && root.classList.contains('expanded')) {
        root.classList.remove('expanded');
        if (backdrop) {
          backdrop.style.opacity = '0';
          setTimeout(() => { backdrop.style.display = 'none'; }, 400);
        }
      }
    });
    // 点击页面其他地方关闭下拉
    document.addEventListener('click', () => {
      document.querySelectorAll('.custom-select.open, .ai-circle.open').forEach(el => el.classList.remove('open'));
    });
  },

  // 按标点断句：每句独立一行，避免自动换行打乱诗词排版
  // 词的上下片之间插入空行，让结构更清晰
  formatPoem(text) {
    if (!text) return '';
    const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    // 按主要停顿标点断句：逗号、句号、问号、感叹号、分号
    // 顿号（、）保留在当前句中不拆分，保持词的句读节奏
    const sentences = text.split(/(?<=[，。？！；])/).map(s => s.trim()).filter(Boolean);
    const lines = sentences.map(s => `<span class="poem-line">${escape(s)}</span>`);
    // 对于词：句数较多时（≥6句），中间插入空行区分上下片
    if (lines.length >= 6) {
      const mid = Math.ceil(lines.length / 2);
      lines.splice(mid, 0, '<span class="poem-gap"></span>');
    }
    return lines.join('');
  },

  // ============== 诗词库管理 ==============
  initPoemManager() {
    const exportBtn = document.getElementById('exportPoemsBtn');
    const importBtn = document.getElementById('importPoemsBtn');
    const resetBtn = document.getElementById('resetPoemsBtn');
    const fileInput = document.getElementById('poemsFileInput');
    if (!exportBtn || !importBtn || !resetBtn || !fileInput) return;

    exportBtn.addEventListener('click', () => this.exportPoems());
    importBtn.addEventListener('click', () => fileInput.click());
    resetBtn.addEventListener('click', () => this.resetPoems());
    fileInput.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) this.importPoems(f);
      fileInput.value = '';
    });
  },

  // 获取当前生效的诗词库（用户库 + 默认库合并，按 title+author 去重）
  async getCurrentPoems() {
    const stored = await Storage.getAll('user_poems');
    const userPoems = (stored.user_poems && Array.isArray(stored.user_poems)) ? stored.user_poems : [];
    const defaultPoems = window.POEMS || [];
    // 合并并去重（用户库优先）
    const seen = new Set();
    const merged = [];
    for (const p of [...userPoems, ...defaultPoems]) {
      const key = (p.title || '') + '|' + (p.author || '');
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(p);
    }
    return merged;
  },

  // 导出为 JSON 文件
  async exportPoems() {
    const poems = await this.getCurrentPoems();
    if (!poems.length) { this.toast('诗词库为空，无法导出', 'err'); return; }
    const json = JSON.stringify(poems, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const ts = new Date();
    const pad = n => String(n).padStart(2, '0');
    a.download = `poems_${ts.getFullYear()}${pad(ts.getMonth()+1)}${pad(ts.getDate())}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    this.toast(`已导出 ${poems.length} 首诗词`, 'ok');
  },

  // 导入 JSON 文件，校验并替换当前诗词库
  importPoems(file) {
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        if (!Array.isArray(data)) { this.toast('格式错误：应为数组', 'err'); return; }
        // 校验每条记录的必需字段
        const valid = [];
        let bad = 0;
        for (const it of data) {
          if (it && typeof it.title === 'string' && typeof it.author === 'string'
              && typeof it.excerpt === 'string' && typeof it.full === 'string') {
            valid.push({ title: it.title, author: it.author, excerpt: it.excerpt, full: it.full });
          } else { bad++; }
        }
        if (!valid.length) { this.toast('未发现有效诗词记录', 'err'); return; }
        await Storage.setAll({ user_poems: valid });
        this.dailyQuote();
        const msg = bad > 0
          ? `已导入 ${valid.length} 首（${bad} 条格式不符已跳过）`
          : `已导入 ${valid.length} 首诗词`;
        this.toast(msg, 'ok');
      } catch (err) {
        this.toast('导入失败：JSON 解析错误', 'err');
      }
    };
    reader.readAsText(file, 'utf-8');
  },

  // 恢复为内置默认诗词库
  async resetPoems() {
    await Storage.removeKey('user_poems');
    this.dailyQuote();
    this.toast(`已恢复为内置诗词库（${(window.POEMS || []).length} 首）`, 'ok');
  },

  // 清理用户库中只有名句没有全文的记录
  async cleanupUserPoems() {
    const stored = await Storage.getAll('user_poems');
    const userPoems = (stored.user_poems && Array.isArray(stored.user_poems)) ? stored.user_poems : [];
    if (!userPoems.length) return 0;
    const valid = userPoems.filter(p => p.full && p.full.length > (p.excerpt || '').length + 5);
    const removed = userPoems.length - valid.length;
    if (removed > 0) {
      await Storage.setAll({ user_poems: valid });
    }
    return removed;
  },

  // ============== 背景图导入导出 ==============
  // 背景缓存在 chrome.storage.local（base64），导出为 JSON 后可拷到离线电脑导入，无需联网即可用
  initBgTransfer() {
    const exportBtn = document.getElementById('exportBgBtn');
    const importBtn = document.getElementById('importBgBtn');
    const fileInput = document.getElementById('bgFileInput');
    if (!exportBtn || !importBtn || !fileInput) return;

    exportBtn.addEventListener('click', () => this.exportBackgrounds());
    importBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) this.importBackgrounds(f);
      fileInput.value = '';
    });
  },

  // 导出背景图缓存为 JSON 文件
  async exportBackgrounds() {
    const stored = await Storage.getAll('bg_images');
    const images = (stored.bg_images && Array.isArray(stored.bg_images)) ? stored.bg_images : [];
    if (!images.length) { this.toast('暂无缓存背景图，联网使用几天后再导出', 'err'); return; }
    const payload = {
      type: 'yijianshufang-backgrounds',
      version: 1,
      exportedAt: new Date().toISOString(),
      images
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const ts = new Date();
    const pad = n => String(n).padStart(2, '0');
    a.download = `backgrounds_${ts.getFullYear()}${pad(ts.getMonth()+1)}${pad(ts.getDate())}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    this.toast(`已导出 ${images.length} 张背景图`, 'ok');
  },

  // 导入背景图 JSON 文件：逐张解码校验后替换缓存，并立即刷新显示
  importBackgrounds(file) {
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        // 兼容两种格式：{ images: [...] } 或纯数组
        const list = Array.isArray(data) ? data : (data && Array.isArray(data.images) ? data.images : null);
        if (!list) { this.toast('格式错误：不是有效的背景图文件', 'err'); return; }
        const candidates = list.filter(s => typeof s === 'string' && s.startsWith('data:image/'));
        if (!candidates.length) { this.toast('文件中没有可用的背景图', 'err'); return; }
        this.toast(`正在校验 ${candidates.length} 张图片...`);
        // 逐张实际解码，剔除损坏数据
        const results = await Promise.all(candidates.map(s => this.testImageData(s)));
        const valid = candidates.filter((_, i) => results[i]);
        if (!valid.length) { this.toast('图片数据均已损坏，无法导入', 'err'); return; }
        const images = valid.slice(0, 10);
        // bg_last_fetch 置为今天，避免导入当天触发新下载把导入的图挤出去
        await Storage.setAll({
          bg_images: images,
          bg_last_fetch: new Date().toISOString().slice(0, 10)
        });
        console.info('[背景] 已导入', images.length, '张，共',
          (images.join('').length / 1024 / 1024).toFixed(1), 'MB');
        this.loadBackground();
        const bad = candidates.length - valid.length;
        let msg = `已导入 ${images.length} 张背景图`;
        if (bad > 0) msg += `（${bad} 张损坏已跳过）`;
        if (valid.length > 10) msg += '（超出上限仅保留 10 张）';
        this.toast(msg, 'ok');
      } catch (err) {
        this.toast('导入失败：JSON 解析错误', 'err');
      }
    };
    reader.readAsText(file, 'utf-8');
  },

  // 测试图片数据能否真实解码（10 秒超时兜底）
  testImageData(src) {
    return new Promise((resolve) => {
      const img = new Image();
      const timer = setTimeout(() => { img.onload = img.onerror = null; resolve(false); }, 10000);
      img.onload = () => { clearTimeout(timer); resolve(img.naturalWidth > 0); };
      img.onerror = () => { clearTimeout(timer); resolve(false); };
      img.src = src;
    });
  },

  // ============== Toast ==============
  toastTimer: null,
  toast(msg, type = '') {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.className = 'toast show' + (type ? ' ' + type : '');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      t.classList.remove('show');
    }, 2400);
  },

  // ============== 上下文菜单 ==============
  showContextMenu(x, y, items) {
    this.hideContextMenu();
    const menu = document.createElement('div');
    menu.className = 'ctx-menu';
    menu.id = 'ctxMenu';
    menu.style.left = Math.min(x, window.innerWidth - 180) + 'px';
    menu.style.top = Math.min(y, window.innerHeight - items.length * 36 - 20) + 'px';
    items.forEach(it => {
      if (it.divider) {
        const d = document.createElement('div');
        d.className = 'ctx-divider';
        menu.appendChild(d);
      } else {
        const item = document.createElement('div');
        item.className = 'ctx-item' + (it.danger ? ' danger' : '');
        item.innerHTML = `<span style="width:14px;text-align:center;">${it.icon || ''}</span><span>${it.label}</span>`;
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          this.hideContextMenu();
          it.onClick && it.onClick();
        });
        menu.appendChild(item);
      }
    });
    document.body.appendChild(menu);
  },
  hideContextMenu() {
    const m = document.getElementById('ctxMenu');
    if (m) m.remove();
  }
};

document.addEventListener('DOMContentLoaded', () => App.init());
