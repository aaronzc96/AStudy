// 主应用入口
const App = {
  _bgObjUrl: null, // 当前背景的 objectURL（用于释放内存）
  backgroundRefreshRequest: '2026-12-09-new-ten',

  async init() {
    I18n.init();
    await this.bootstrapOfflinePack();
    this.greeting();
    this.heroTitle();
    this.dailyQuote();
    this.initQuoteToggle();
    this.loadBackground();

    Search.init();
    AISearch.init();
    Bookmarks.init();
    if (typeof WestiePet !== 'undefined') WestiePet.init();
    document.addEventListener('astudy:languagechange', () => this.refreshLanguage());

    // 全局点击关闭右键菜单与下拉
    document.addEventListener('click', () => this.hideContextMenu());

    // ESC 关闭弹窗 / 菜单
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (Bookmarks.closeEdit) Bookmarks.closeEdit();
        this.hideContextMenu();
      }
    });

    this.initFooterMenus();
    // 性能模式（关闭全屏模糊 / 毛玻璃 / 粒子，输入法更跟手）
    this.initPerfMode();
    // 诗词库管理
    this.initPoemManager();
    // 背景图导入导出
    this.initBgTransfer();
    this.initOfflinePackTransfer();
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
  // 每次刷新随机选一张，本地保留 10 张（IndexedDB 存 Blob），每天整组更新
  // 直接在前端 fetch + 存储，避开 service worker 休眠问题
  // 任何存储环节失败都不阻塞显示：最终一定回退到内置兜底图
  async loadBackground() {
    const el = document.getElementById('bgImage');
    if (!el) return;
    try {
      // 旧版本把 base64 数组存在 chrome.storage.local，先迁移到 IndexedDB
      await this.migrateLegacyBackgrounds();
    } catch (e) { console.warn('[背景] 迁移异常:', e); }

    let blobs = [];
    try {
      blobs = (await IDB.get('bg_blobs')) || [];
    } catch (e) {
      console.warn('[背景] IndexedDB 不可用，仅本次会话使用兜底背景:', e);
    }
    if (!Array.isArray(blobs)) blobs = [];

    let lastFetch = '';
    let refreshApplied = '';
    try {
      const stored = await Storage.getAll(['bg_last_fetch', 'bg_refresh_applied']);
      lastFetch = stored.bg_last_fetch || '';
      refreshApplied = stored.bg_refresh_applied || '';
    } catch (e) { /* 忽略：仅影响每日下载节奏 */ }
    const today = this.backgroundDateKey();

    if (blobs.length) {
      // 有缓存：先显示，绝不让网络请求阻塞背景（离线时下载最长挂 30s）
      this.showRandomBackground(blobs, el);
      // 今日首次 → 后台下载整组新图，全部成功后一次替换旧缓存。
      if (refreshApplied !== this.backgroundRefreshRequest && navigator.onLine) {
        this.updateBackgrounds(blobs, today).then(async ok => {
          if (!ok) return;
          await Storage.setAll({ bg_refresh_applied: this.backgroundRefreshRequest });
          const fresh = (await IDB.get('bg_blobs')) || [];
          this.showRandomBackground(fresh, el);
          this.toast(I18n.t('已自动更换 10 张背景，可导出离线包',
            'Updated 10 backgrounds. You can export an offline pack'), 'ok');
        }).catch(e => console.warn('[背景] 一次性更换失败:', e));
      } else if (lastFetch !== today && navigator.onLine) {
        this.updateBackgrounds(blobs, today);
      } else if (lastFetch === today && blobs.length < 10 && navigator.onLine) {
        this.supplementBackgrounds(blobs, today);
      }
      return;
    }

    // 无缓存：先亮内置兜底图，再尝试下载（离线时兜底图立刻可见）
    this.showBuiltinBackground(el);
    // 离线时不发起必然失败的网络请求，也不制造无意义的控制台告警。
    if (!navigator.onLine) return;
    const blob = await this.fetchOneBackground();
    if (blob) {
      blobs.push(blob);
      try {
        await IDB.set('bg_blobs', blobs);
      } catch (e) { console.warn('[背景] 存储失败（不影响本次显示）:', e); }
      this.supplementBackgrounds(blobs, today);
      this.showRandomBackground(blobs, el);
    }
  },

  backgroundDateKey() {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  },

  // 旧数据迁移：chrome.storage.local 的 base64 数组 → IndexedDB 的 Blob 数组
  async migrateLegacyBackgrounds() {
    try {
      const stored = await Storage.getAll(['bg_images']);
      const legacy = stored.bg_images;
      if (!Array.isArray(legacy)) return;
      const blobs = [];
      for (const dataUrl of legacy) {
        if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
          try { blobs.push(await BlobUtil.dataUrlToBlob(dataUrl)); } catch (e) { /* 跳过损坏项 */ }
        }
      }
      // 只有全部转换成功才落库并清旧键；否则保留旧键下次重试
      if (blobs.length && blobs.length === legacy.length) {
        await IDB.set('bg_blobs', blobs.slice(-10));
        await Storage.removeKey('bg_images');
        console.info('[背景] 已迁移', blobs.length, '张至 IndexedDB');
      } else if (legacy.length && !blobs.length) {
        await Storage.removeKey('bg_images'); // 全部损坏，直接清掉空壳
      } else {
        await IDB.set('bg_blobs', blobs.slice(-10));
        await Storage.removeKey('bg_images'); // 部分成功也落库，避免反复解析大字符串
        console.warn('[背景] 迁移部分成功:', blobs.length, '/', legacy.length);
      }
    } catch (e) {
      console.warn('[背景] 迁移失败:', e);
    }
  },

  // 用已解码的壁纸生成小尺寸模糊副本，交互时只切换其透明度。
  setBgImage(img) {
    const el = document.getElementById('bgImage');
    if (el) {
      el.style.backgroundImage = `url("${img.src}")`;
      el.classList.add('loaded');
    }
    const canvas = document.getElementById('bgBlurLayer');
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;

    const scale = Math.min(1, 480 / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.width = width;
    canvas.height = height;
    // 先铺底，再把模糊图绘制到画布边缘之外，避免留下透明边。
    ctx.drawImage(img, 0, 0, width, height);
    const radius = Math.max(1, Math.round(Math.min(width, height) / 60));
    const bleed = radius * 3;
    ctx.filter = `blur(${radius}px)`;
    ctx.drawImage(img, -bleed, -bleed, width + bleed * 2, height + bleed * 2);
  },

  // 随机展示一张缓存背景；图片损坏时自动剔除并重试，全部损坏回退内置背景
  showRandomBackground(blobs, el) {
    if (!blobs.length) { this.showBuiltinBackground(el); return; }
    const idx = Math.floor(Math.random() * blobs.length);
    const blob = blobs[idx];
    if (!(blob instanceof Blob)) {
      blobs.splice(idx, 1);
      Promise.resolve(IDB.set('bg_blobs', blobs)).catch(() => {});
      this.showRandomBackground(blobs, el);
      return;
    }
    const objUrl = URL.createObjectURL(blob);
    const tmp = new Image();
    tmp.onload = async () => {
      // 释放上一张的 objectURL
      if (this._bgObjUrl && this._bgObjUrl !== objUrl) URL.revokeObjectURL(this._bgObjUrl);
      this._bgObjUrl = objUrl;
      this.setBgImage(tmp);
      // 按区域计算亮度：顶栏、中部、底部独立判断
      this.applyBrightnessTheme(await this.getImageRegionalBrightness(tmp));
    };
    tmp.onerror = () => {
      URL.revokeObjectURL(objUrl);
      console.warn('[背景] 图片数据损坏，剔除后重试（剩余', blobs.length - 1, '张）');
      blobs.splice(idx, 1);
      Promise.resolve(IDB.set('bg_blobs', blobs)).catch(() => {});
      this.showRandomBackground(blobs, el);
    };
    tmp.src = objUrl;
  },

  // 内置兜底背景（离线且无缓存时）
  showBuiltinBackground(el) {
    console.info('[背景] 无可用缓存，使用内置默认背景');
    const builtins = ['images/bg1.jpg', 'images/bg2.jpg', 'images/bg3.jpg'];
    const fallback = builtins[Math.floor(Math.random() * builtins.length)];
    const tmp = new Image();
    tmp.onload = async () => {
      this.setBgImage(tmp);
      this.applyBrightnessTheme(await this.getImageRegionalBrightness(tmp));
    };
    tmp.src = fallback;
  },

  // 将区域亮度应用到主题属性：阈值 0.55 偏保守，
  // 中等亮度图片宁可按暗色处理（暗色文字 + 阴影比亮色文字更耐噪）
  applyBrightnessTheme(regions) {
    const r = regions || { top: 0.5, mid: 0.5, bot: 0.5 };
    const root = document.documentElement;
    root.style.setProperty('--ui-hue', `${Math.round(r.hue ?? 160)}deg`);
    root.dataset.bgTop = r.top > 0.55 ? 'light' : 'dark';
    root.dataset.bgMid = r.mid > 0.55 ? 'light' : 'dark';
    root.dataset.bgBot = r.bot > 0.55 ? 'light' : 'dark';
    // 整体主题（用于全局变量）：取中部为代表
    root.dataset.bg = r.mid > 0.55 ? 'light' : 'dark';
    // 控件与面板统一使用一个明暗方案，避免顶部和中部出现不同色块。
    root.dataset.uiTone = r.top * 0.35 + r.mid * 0.5 + r.bot * 0.15 > 0.5
      ? 'light' : 'dark';
  },

  // 按三张一批获取 10 张；有一张失败就保留旧缓存。
  async updateBackgrounds(_blobs, today) {
    if (this._bgUpdatePromise) return this._bgUpdatePromise;
    this._bgUpdatePromise = (async () => {
      try {
        const fresh = [];
        const seedBase = `${Date.now()}-${Math.floor(Math.random() * 1000000)}`;
        for (let start = 0; start < 10; start += 3) {
          const batch = await Promise.all(
            Array.from({ length: Math.min(3, 10 - start) }, (_, i) =>
              this.fetchOneBackground(`${seedBase}-${start + i}`))
          );
          if (batch.some(blob => !blob)) return false;
          fresh.push(...batch);
        }
        await IDB.set('bg_blobs', fresh);
        await Storage.setAll({ bg_last_fetch: today });
        return true;
      } catch (e) {
        console.warn('[背景] 后台更新失败:', e);
        return false;
      }
    })();
    try { return await this._bgUpdatePromise; }
    finally { this._bgUpdatePromise = null; }
  },

  // 后台补充图片到 10 张（不阻塞显示）
  async supplementBackgrounds(blobs, today) {
    while (blobs.length < 10) {
      if (this._bgUpdatePromise) break;
      try {
        const blob = await this.fetchOneBackground();
        if (!blob) break;
        if (this._bgUpdatePromise) break;
        blobs.push(blob);
        await IDB.set('bg_blobs', blobs);
        if (blobs.length === 10) await Storage.setAll({ bg_last_fetch: today });
      } catch (e) {
        console.warn('[背景] 补充失败:', e);
        break;
      }
    }
  },

  // 下载单张背景图（前端 fetch，Picsum 随机图），返回 Blob 或 null
  async fetchOneBackground(seed = Math.floor(Math.random() * 100000)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('timeout')), 30000);
    try {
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
      if (!/^image\//.test(blob.type || '')) {
        console.warn('[背景] 非图片类型:', blob.type);
        return null;
      }
      return blob;
    } catch (err) {
      clearTimeout(timer);
      console.warn('[背景] 下载异常:', err && err.message);
      return null;
    }
  },
  // 按实际 cover 裁切范围采样壁纸：分区亮度用于文字对比，主色相供控件共用。
  getImageRegionalBrightness(img) {
    return new Promise((resolve) => {
      try {
        if (!img || !img.complete) { resolve({ top: 0.5, mid: 0.5, bot: 0.5 }); return; }
        const canvas = document.createElement('canvas');
        const w = 60, h = 60;
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const viewportRatio = Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight);
        let sx = 0, sy = 0, sw = iw, sh = ih;
        if (iw / ih > viewportRatio) {
          sw = ih * viewportRatio;
          sx = (iw - sw) / 2;
        } else {
          sh = iw / viewportRatio;
          sy = (ih - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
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
        let hueX = 0, hueY = 0, chromaTotal = 0;
        for (let i = 0; i < fullData.length; i += 4) {
          const red = fullData[i] / 255;
          const green = fullData[i + 1] / 255;
          const blue = fullData[i + 2] / 255;
          const max = Math.max(red, green, blue);
          const min = Math.min(red, green, blue);
          const chroma = max - min;
          if (chroma < 0.08 || max < 0.14 || min > 0.93) continue;
          let hue;
          if (max === red) hue = ((green - blue) / chroma) % 6;
          else if (max === green) hue = (blue - red) / chroma + 2;
          else hue = (red - green) / chroma + 4;
          const radians = hue * Math.PI / 3;
          hueX += Math.cos(radians) * chroma;
          hueY += Math.sin(radians) * chroma;
          chromaTotal += chroma;
        }
        const hue = chromaTotal && Math.hypot(hueX, hueY) / chromaTotal > 0.1
          ? (Math.atan2(hueY, hueX) * 180 / Math.PI + 360) % 360
          : 160;
        resolve({
          top: calcBand(0, bandHeight),
          mid: calcBand(bandHeight, bandHeight * 2),
          bot: calcBand(bandHeight * 2, h),
          hue
        });
      } catch (e) {
        console.warn('[背景] 区域亮度计算失败:', e && e.message);
        resolve({ top: 0.5, mid: 0.5, bot: 0.5 });
      }
    });
  },

  // 当前页显示上次获取的短句，本次请求只更新缓存，下一次打开才使用。
  heroTitle() {
    if (I18n.lang === 'en') {
      const el = document.querySelector('.hero-title .gradient-text');
      const online = this.getEnglishHeroPool();
      const quotes = online.length ? online
        : (window.EN_QUOTES || []).map(text => ({ text }));
      if (!el || !quotes.length) return;
      let last = '';
      try { last = localStorage.getItem('en_quote_last_shown') || ''; } catch (e) { /* Session only. */ }
      const choices = quotes.filter(item => item.text !== last);
      const candidates = choices.length ? choices : quotes;
      const quote = candidates[Math.floor(Math.random() * candidates.length)];
      el.textContent = quote.text;
      el.removeAttribute('href');
      el.removeAttribute('title');
      this.showEnglishHeroSource(quote);
      try { localStorage.setItem('en_quote_last_shown', quote.text); } catch (e) { /* Session only. */ }
      return;
    }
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
    const now = new Date();
    const dayNumber = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
    const idx = dayNumber % titles.length;
    const el = document.querySelector('.hero-title .gradient-text');
    if (!el) return;
    const pool = this.getHeroTitlePool();
    let lastShown = '';
    try { lastShown = localStorage.getItem('hero_quote_last_shown') || ''; } catch (e) { /* 缓存不可用 */ }
    const next = pool.find(item => this.cleanHeroTitle(item.hitokoto) !== lastShown) || pool[0];
    if (!next || !this.renderHeroTitle(el, next)) {
      const previousIndex = titles.indexOf(lastShown);
      const fallback = titles[previousIndex < 0 ? idx : (previousIndex + 1) % titles.length];
      el.textContent = fallback;
      el.removeAttribute('href');
      el.removeAttribute('title');
    }
    try { localStorage.setItem('hero_quote_last_shown', el.textContent); } catch (e) { /* 缓存不可用 */ }
    if (navigator.onLine) this.fetchHeroTitle();
  },

  getEnglishHeroPool() {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem('en_quote_pool') || '[]'); } catch (e) { /* 缓存不可用 */ }
    return (Array.isArray(saved) ? saved : []).filter(item =>
      item && item.source === 'PoetryDB' && typeof item.text === 'string' &&
      item.text.length >= 12 && item.text.length <= 90 &&
      typeof item.title === 'string' && typeof item.author === 'string'
    ).slice(0, 20);
  },

  showEnglishHeroSource(quote) {
    const el = document.getElementById('greeting');
    if (!el) return;
    el.replaceChildren();
    if (quote.source !== 'PoetryDB') return;
    el.append(document.createTextNode(`${quote.author} · `));
    const link = document.createElement('a');
    link.href = 'https://poetrydb.org/';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'PoetryDB';
    link.title = `${quote.title} · PoetryDB · CC BY 4.0`;
    el.append(link);
  },

  cleanHeroTitle(value) {
    return typeof value === 'string'
      ? value.trim().replace(/[\p{P}\p{S}\s]+$/gu, '').trim()
      : '';
  },

  isHeroTitleUsable(value) {
    const quote = this.cleanHeroTitle(value);
    return !!quote && quote.length <= 36 && !quote.includes('回') &&
      typeof HeroFont !== 'undefined' && HeroFont.supports(quote);
  },

  getHeroTitlePool() {
    let saved = [], legacy = null;
    try {
      saved = JSON.parse(localStorage.getItem('hero_quote_pool') || '[]');
      legacy = JSON.parse(localStorage.getItem('hero_quote_cache') || 'null');
    } catch (e) { /* 缓存不可用 */ }
    const items = [...(Array.isArray(saved) ? saved : []), legacy];
    const seen = new Set();
    return items.filter(item => {
      if (!this.isHeroTitleUsable(item?.hitokoto)) return false;
      const text = this.cleanHeroTitle(item.hitokoto);
      if (seen.has(text)) return false;
      seen.add(text);
      return true;
    }).slice(0, 8);
  },

  renderHeroTitle(el, data) {
    const quote = this.cleanHeroTitle(data?.hitokoto);
    if (!this.isHeroTitleUsable(quote)) return false;
    el.textContent = quote;
    el.removeAttribute('href');
    el.removeAttribute('title');
    return true;
  },

  async fetchHeroTitle() {
    // 初次建立两条在线短句缓存，后续每次刷新补入一条，减少连续重复。
    const target = this.getHeroTitlePool().length < 2
      ? 2 - this.getHeroTitlePool().length : 1;
    let accepted = 0;
    for (let attempt = 0; attempt < 5; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 550));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const response = await fetch('https://v1.hitokoto.cn/?c=d&c=e&c=f&max_length=24&encode=json', {
          signal: controller.signal,
          credentials: 'omit',
          cache: 'no-store'
        });
        if (!response.ok) return;
        const data = await response.json();
        const quote = this.cleanHeroTitle(data?.hitokoto);
        let lastShown = '';
        try { lastShown = localStorage.getItem('hero_quote_last_shown') || ''; } catch (e) { /* 缓存不可用 */ }
        const pool = this.getHeroTitlePool();
        if (!this.isHeroTitleUsable(quote) || quote === lastShown ||
            pool.some(item => this.cleanHeroTitle(item.hitokoto) === quote)) continue;
        data.hitokoto = quote;
        try {
          localStorage.setItem('hero_quote_pool', JSON.stringify([data, ...pool].slice(0, 8)));
          localStorage.setItem('hero_quote_cache', JSON.stringify(data));
        } catch (e) { /* 缓存不可用 */ }
        if (++accepted >= target) return;
      } catch (e) {
        // 请求失败时保留旧缓存，下次打开仍可显示。
        return;
      } finally {
        clearTimeout(timer);
      }
    }
  },

  greeting() {
    const el = document.getElementById('greeting');
    if (el) el.textContent = '';
  },

  async dailyQuote() {
    const english = I18n.lang === 'en';
    const storageKey = english ? 'user_poems_en' : 'user_poems';
    // 读取本地诗词库：用户自定义库 + 内置默认库（合并，不替换）
    let userPoems = [];
    let onlinePoems = [];
    try {
      const stored = await Storage.get(storageKey);
      userPoems = Array.isArray(stored) ? stored : [];
      if (english) {
        const cached = await Storage.get('online_poems_en');
        onlinePoems = Array.isArray(cached)
          ? cached.filter(poem => poem?.source === 'PoetryDB' && typeof poem.full === 'string') : [];
      }
    } catch (e) { console.warn('[诗词] 读取用户库失败:', e); }
    if (english !== (I18n.lang === 'en')) return;
    const defaultPoems = english ? (window.EN_POEMS || []) : (window.POEMS || []);
    // 合并：用户库 + 默认库（用户库排前面，便于优先展示新获取的诗）
    const localPool = english && onlinePoems.length >= 2
      ? [...userPoems, ...onlinePoems]
      : [...userPoems, ...onlinePoems, ...defaultPoems];

    // 每次打开换一首；分别记住中英文上次展示的诗，避免连续重复。
    const identity = poem => `${poem.title || ''}\u0000${poem.author || ''}\u0000${poem.excerpt || ''}`;
    const seen = new Set();
    const uniquePool = localPool.filter(poem => {
      const key = identity(poem);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (uniquePool.length > 0) {
      const lastKey = english ? 'last_poem_en' : 'last_poem_zh';
      let last = '';
      try { last = localStorage.getItem(lastKey) || ''; } catch (e) { /* 缓存不可用 */ }
      const choices = uniquePool.filter(poem => identity(poem) !== last);
      const candidates = choices.length ? choices : uniquePool;
      const selected = candidates[Math.floor(Math.random() * candidates.length)];
      this.renderPoem(selected);
      try { localStorage.setItem(lastKey, identity(selected)); } catch (e) { /* 缓存不可用 */ }
    } else {
      console.warn('[诗词] 本地库为空，无法展示');
    }

    // 在线时后台获取一首新诗入库（不阻塞展示）
    if (english) {
      EnglishPoetry.refresh();
    } else if (navigator.onLine) {
      this.fetchOnlinePoem().then(async (online) => {
        if (!online) return;
        // 校验是否有全文，且全文长度大于名句（避免只有一句的污染库）
        if (!online.full || online.full.length <= online.excerpt.length + 5) {
          console.warn('[诗词] 全文长度不足，不入库');
          return;
        }
        // 按 title + author 去重（同时检查用户库与默认库）
        const fresh = await Storage.getAll('user_poems');
        const cur = (fresh.user_poems && Array.isArray(fresh.user_poems)) ? fresh.user_poems : [];
        const exists = [...cur, ...defaultPoems].some(p =>
          p.title === online.title && p.author === online.author
        );
        if (exists) return;
        const merged = [online, ...cur].slice(0, 500);
        await Storage.setAll({ user_poems: merged });
        // 本次只入库，下次打开再参与选择，避免正在阅读时诗句突然变化。
      }).catch((err) => { console.warn('[诗词] 后台获取异常:', err); });
    }
  },
  // 渲染一首诗词到页面
  renderPoem(p) {
    const root = document.getElementById('dailyQuote');
    if (!root) return;
    root.querySelector('.quote-text').textContent = p.excerpt || '';
    root.querySelector('.quote-title').textContent = I18n.lang === 'en'
      ? (p.title || 'Untitled') : `《${p.title || '佚名'}》`;
    const authorEl = root.querySelector('.quote-author');
    authorEl.textContent = p.author || '';
    authorEl.hidden = !p.author;
    const sourceEl = document.getElementById('quoteSource');
    if (sourceEl) sourceEl.hidden = p.source !== 'PoetryDB';
    const fullEl = root.querySelector('.quote-full');
    fullEl.innerHTML = this.formatPoem(p.full || p.excerpt || '');
    root.classList.remove('expanded');
  },

  refreshLanguage() {
    this.greeting();
    this.heroTitle();
    this.dailyQuote();
    if (typeof Search !== 'undefined') {
      Search._lastHistorySig = '';
      Search.renderHistory(document.getElementById('searchInput')?.value.trim() || '');
      Search.renderPopover();
    }
    if (typeof Bookmarks !== 'undefined') Bookmarks.refreshLanguage?.();
    if (typeof WestiePet !== 'undefined') WestiePet.refreshLanguage?.();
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
      if (!resp || !resp.ok || !resp.data || !resp.data.origin) {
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
      return { title, author, excerpt, full };
    } catch (e) {
      console.warn('[诗词] 获取异常:', e);
      return null;
    }
  },

  initQuoteToggle() {
    const root = document.getElementById('dailyQuote');
    const backdrop = document.getElementById('quoteBackdrop');
    const closeBtn = document.getElementById('quoteCloseBtn');
    if (!root) return;
    // 点击诗句：展开（仅在未展开时）
    root.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!root.classList.contains('expanded')) {
        root.classList.add('expanded');
      }
    });
    // 点击遮罩（诗句边框之外）：收起
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        e.stopPropagation();
        root.classList.remove('expanded');
      });
    }
    closeBtn?.addEventListener('click', e => {
      e.stopPropagation();
      root.classList.remove('expanded');
    });
    // ESC 收起
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && root.classList.contains('expanded')) {
        root.classList.remove('expanded');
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
    if (I18n.lang === 'en') {
      return text.split(/\r?\n/).map(line => line.trim()
        ? `<span class="poem-line">${escape(line)}</span>`
        : '<span class="poem-gap"></span>').join('');
    }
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
  // ============== 页脚分类菜单 ==============
  initFooterMenus() {
    const groups = [...document.querySelectorAll('.footer-group')];
    this.closeFooterMenus = () => {
      for (const group of groups) {
        group.querySelector('.footer-popover').hidden = true;
        group.querySelector('.footer-menu-trigger').setAttribute('aria-expanded', 'false');
      }
    };
    for (const group of groups) {
      const trigger = group.querySelector('.footer-menu-trigger');
      const menu = group.querySelector('.footer-popover');
      trigger.addEventListener('click', e => {
        e.stopPropagation();
        const opening = menu.hidden;
        this.closeFooterMenus();
        menu.hidden = !opening;
        trigger.setAttribute('aria-expanded', String(opening));
      });
      menu.addEventListener('click', e => {
        e.stopPropagation();
        if (e.target.closest('button')) this.closeFooterMenus();
      });
    }
    document.addEventListener('click', () => this.closeFooterMenus());
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') this.closeFooterMenus();
    });
  },

  // ============== 性能模式 ==============
  // 页脚按钮开关；状态存 settings.perf_mode，跨会话保留
  async initPerfMode() {
    const btn = document.getElementById('perfModeBtn');
    if (!btn) return;
    let on = false;
    try {
      on = (await Storage.getSetting('perf_mode', false)) === true;
    } catch (e) { on = false; }

    const apply = () => {
      document.body.classList.toggle('perf-mode', on);
      btn.classList.toggle('on', on);
      btn.textContent = on ? I18n.t('性能：开', 'Perf: On')
        : I18n.t('性能：关', 'Perf: Off');
    };
    apply();
    document.addEventListener('astudy:languagechange', apply);

    btn.addEventListener('click', async () => {
      on = !on;
      apply();
      await Storage.setSetting('perf_mode', on);
      this.toast(on
        ? I18n.t('性能模式已开启：模糊与粒子已关闭', 'Performance mode on: blur and particles are off')
        : I18n.t('性能模式已关闭：恢复全部动效', 'Performance mode off: visual effects restored'), 'ok');
    });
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
    const english = I18n.lang === 'en';
    const stored = await Storage.get(english ? 'user_poems_en' : 'user_poems');
    const userPoems = Array.isArray(stored) ? stored : [];
    const cached = english ? await Storage.get('online_poems_en') : [];
    const onlinePoems = Array.isArray(cached)
      ? cached.filter(poem => poem?.source === 'PoetryDB') : [];
    const defaultPoems = english ? (window.EN_POEMS || []) : (window.POEMS || []);
    // 合并并去重（用户库优先）
    const seen = new Set();
    const merged = [];
    for (const p of [...userPoems, ...onlinePoems, ...defaultPoems]) {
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
    if (!poems.length) { this.toast(I18n.t('诗词库为空，无法导出', 'No poems to export'), 'err'); return; }
    this.downloadJson(poems, I18n.lang === 'en' ? 'poems_en' : 'poems',
      I18n.t(`已导出 ${poems.length} 首诗词`, `Exported ${poems.length} poems`));
  },

  // 导入 JSON 文件，校验并替换当前诗词库
  importPoems(file) {
    const english = I18n.lang === 'en';
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        if (!Array.isArray(data)) { this.toast(I18n.t('格式错误：应为数组', 'Invalid format: expected an array'), 'err'); return; }
        // 校验每条记录的必需字段
        const valid = [];
        let bad = 0;
        for (const it of data) {
          if (it && typeof it.title === 'string' && typeof it.author === 'string'
              && typeof it.excerpt === 'string' && typeof it.full === 'string') {
            valid.push({
              title: it.title, author: it.author, excerpt: it.excerpt, full: it.full,
              ...(it.source === 'PoetryDB'
                ? { source: 'PoetryDB', sourceUrl: 'https://poetrydb.org/' } : {})
            });
          } else { bad++; }
        }
        if (!valid.length) { this.toast(I18n.t('未发现有效诗词记录', 'No valid poems found'), 'err'); return; }
        await Storage.set(english ? 'user_poems_en' : 'user_poems', valid);
        if (english === (I18n.lang === 'en')) this.dailyQuote();
        const msg = bad > 0
          ? I18n.t(`已导入 ${valid.length} 首（${bad} 条格式不符已跳过）`,
            `Imported ${valid.length} poems (${bad} invalid entries skipped)`)
          : I18n.t(`已导入 ${valid.length} 首诗词`, `Imported ${valid.length} poems`);
        this.toast(msg, 'ok');
      } catch (err) {
        this.toast(I18n.t('导入失败：JSON 解析错误', 'Import failed: invalid JSON'), 'err');
      }
    };
    reader.readAsText(file, 'utf-8');
  },

  // 恢复为内置默认诗词库
  async resetPoems() {
    await Storage.removeKey(I18n.lang === 'en' ? 'user_poems_en' : 'user_poems');
    this.dailyQuote();
    this.toast(I18n.lang === 'en'
      ? `Restored ${window.EN_POEMS?.length || 0} built-in poems`
      : `已恢复为内置诗词库（${(window.POEMS || []).length} 首）`, 'ok');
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
  // 背景缓存为 IndexedDB Blob；导出为 dataURL JSON 后可拷到离线电脑导入
  initBgTransfer() {
    const refreshBtn = document.getElementById('refreshBgBtn');
    const exportBtn = document.getElementById('exportBgBtn');
    const importBtn = document.getElementById('importBgBtn');
    const fileInput = document.getElementById('bgFileInput');
    if (!exportBtn || !importBtn || !fileInput) return;

    refreshBtn?.addEventListener('click', () => this.refreshBackgrounds(refreshBtn));
    exportBtn.addEventListener('click', () => this.exportBackgrounds());
    importBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) this.importBackgrounds(f);
      fileInput.value = '';
    });
  },

  async refreshBackgrounds(button) {
    if (!navigator.onLine) { this.toast(I18n.t('当前离线，无法获取新背景', 'You are offline. Could not fetch new backgrounds'), 'err'); return; }
    button.disabled = true;
    this.toast(I18n.t('正在获取 10 张新背景，请稍候', 'Fetching 10 new backgrounds…'));
    try {
      const ok = await this.updateBackgrounds(null, this.backgroundDateKey());
      if (!ok) { this.toast(I18n.t('获取未全部成功，已保留原来的背景', 'Could not fetch all images. Kept your current backgrounds'), 'err'); return; }
      await Storage.setAll({ bg_refresh_applied: this.backgroundRefreshRequest });
      const blobs = (await IDB.get('bg_blobs')) || [];
      this.showRandomBackground(blobs, document.getElementById('bgImage'));
      this.toast(I18n.t('已更换 10 张背景；导出离线包可带走', 'Updated 10 backgrounds. Export an offline pack to share them'), 'ok');
    } catch (e) {
      this.toast(I18n.t('更换失败，已保留原来的背景', 'Update failed. Kept your current backgrounds'), 'err');
    } finally {
      button.disabled = false;
    }
  },

  // 导出背景图缓存为 JSON 文件（dataURL 数组，与旧版格式兼容）
  async exportBackgrounds() {
    let blobs = (await IDB.get('bg_blobs')) || [];
    if (!Array.isArray(blobs) || !blobs.length) {
      this.toast(I18n.t('暂无缓存背景图，联网使用几天后再导出', 'No cached backgrounds yet'), 'err');
      return;
    }
    const images = [];
    for (const b of blobs) {
      try { images.push(await BlobUtil.blobToDataUrl(b)); } catch (e) { /* 跳过损坏项 */ }
    }
    if (!images.length) { this.toast(I18n.t('图片数据均已损坏，无法导出', 'No usable images to export'), 'err'); return; }
    const payload = {
      type: 'yijianshufang-backgrounds',
      version: 1,
      exportedAt: new Date().toISOString(),
      images
    };
    this.downloadJson(payload, 'backgrounds', `已导出 ${images.length} 张背景图`);
  },

  // 导入背景图 JSON 文件：逐张解码校验后替换缓存，并立即刷新显示
  importBackgrounds(file) {
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        // 兼容两种格式：{ images: [...] } 或纯数组
        const list = Array.isArray(data) ? data : (data && Array.isArray(data.images) ? data.images : null);
        if (!list) { this.toast(I18n.t('格式错误：不是有效的背景图文件', 'Invalid background file'), 'err'); return; }
        const candidates = list.filter(s => typeof s === 'string' && s.startsWith('data:image/'));
        if (!candidates.length) { this.toast(I18n.t('文件中没有可用的背景图', 'No usable backgrounds in this file'), 'err'); return; }
        this.toast(I18n.t(`正在校验 ${candidates.length} 张图片...`, `Checking ${candidates.length} images…`));
        // 逐张实际解码，剔除损坏数据
        const results = await Promise.all(candidates.map(s => this.testImageData(s)));
        const validDataUrls = candidates.filter((_, i) => results[i]);
        if (!validDataUrls.length) { this.toast(I18n.t('图片数据均已损坏，无法导入', 'No usable images to import'), 'err'); return; }
        // 转 Blob 入库
        const blobs = [];
        for (const dataUrl of validDataUrls.slice(0, 10)) {
          try { blobs.push(await BlobUtil.dataUrlToBlob(dataUrl)); } catch (e) { /* 跳过 */ }
        }
        if (!blobs.length) { this.toast(I18n.t('图片数据均已损坏，无法导入', 'No usable images to import'), 'err'); return; }
        // bg_last_fetch 置为今天，避免导入当天触发新下载把导入的图挤出去
        await IDB.set('bg_blobs', blobs);
        await Storage.setAll({
          bg_last_fetch: this.backgroundDateKey(),
          bg_refresh_applied: this.backgroundRefreshRequest
        });
        this.loadBackground();
        const bad = candidates.length - blobs.length;
        let msg = I18n.t(`已导入 ${blobs.length} 张背景图`, `Imported ${blobs.length} backgrounds`);
        if (bad > 0) msg += I18n.t(`（${bad} 张损坏已跳过）`, ` (${bad} damaged images skipped)`);
        if (validDataUrls.length > 10) msg += I18n.t('（超出上限仅保留 10 张）', ' (kept only the first 10)');
        this.toast(msg, 'ok');
      } catch (err) {
        this.toast(I18n.t('导入失败：JSON 解析错误', 'Import failed: invalid JSON'), 'err');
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

  // 离线包放在 newtab.html 同级目录；首次安装时只补齐空白缓存。
  async bootstrapOfflinePack() {
    let hasBackgrounds = false;
    try {
      const blobs = await IDB.get('bg_blobs');
      hasBackgrounds = Array.isArray(blobs) && blobs.length > 0;
    } catch (e) { /* IndexedDB 不可用时继续尝试短句 */ }
    if (hasBackgrounds && this.getHeroTitlePool().length) return;
    try {
      const response = await fetch('offline-pack.json', { cache: 'no-store' });
      if (!response.ok) return;
      await this.applyOfflinePack(await response.json(), { replace: false, validateImages: false });
    } catch (e) {
      console.warn('[离线包] 自动读取失败:', e);
    }
  },

  initOfflinePackTransfer() {
    const exportBtn = document.getElementById('exportOfflinePackBtn');
    const importBtn = document.getElementById('importOfflinePackBtn');
    const fileInput = document.getElementById('offlinePackFileInput');
    if (!exportBtn || !importBtn || !fileInput) return;
    exportBtn.addEventListener('click', () => this.exportOfflinePack());
    importBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (file) await this.importOfflinePack(file);
    });
  },

  async exportOfflinePack() {
    let blobs = [];
    try { blobs = (await IDB.get('bg_blobs')) || []; } catch (e) { /* 无背景缓存 */ }
    const images = [];
    for (const blob of Array.isArray(blobs) ? blobs.slice(0, 10) : []) {
      try {
        const url = await BlobUtil.blobToDataUrl(blob);
        if (this.isOfflineImage(url)) images.push(url);
      } catch (e) { /* 跳过损坏图片 */ }
    }
    const pool = this.getHeroTitlePool();
    const shown = document.querySelector('.hero-title .gradient-text')?.textContent;
    const current = pool.find(item => this.cleanHeroTitle(item.hitokoto) === shown);
    const heroQuotes = current ? [current, ...pool.filter(item => item !== current)] : pool;
    if (!images.length && !heroQuotes.length) {
      this.toast(I18n.t('暂无已获取的背景和在线短句，先联网打开页面',
        'No cached content to export yet'), 'err');
      return;
    }
    const payload = {
      type: 'yijianshufang-offline-pack', version: 1,
      exportedAt: new Date().toISOString(), images,
      heroQuotes: heroQuotes.map(item => this.cleanOfflineQuote(item))
    };
    this.downloadJson(payload, 'offline-pack',
      I18n.t(`已导出 ${images.length} 张背景、${heroQuotes.length} 条短句；将文件放到扩展文件夹`,
        `Exported offline pack with ${images.length} backgrounds`),
      'offline-pack.json');
  },

  async importOfflinePack(file) {
    try {
      const result = await this.applyOfflinePack(JSON.parse(await file.text()),
        { replace: true, validateImages: true });
      if (!result.images && !result.heroQuotes) {
        this.toast(I18n.t('离线包内没有可用的背景或短句', 'No usable content in this offline pack'), 'err');
        return;
      }
      if (result.images) this.loadBackground();
      if (result.heroQuotes) this.heroTitle();
      this.toast(I18n.t(`已导入 ${result.images} 张背景、${result.heroQuotes} 条短句`,
        `Imported offline pack with ${result.images} backgrounds`), 'ok');
    } catch (e) {
      this.toast(I18n.t('导入失败：离线包格式错误', 'Import failed: invalid offline pack'), 'err');
    }
  },

  isOfflineImage(value) {
    return typeof value === 'string' &&
      /^data:image\/(?:jpeg|png|webp|avif);base64,/i.test(value);
  },

  cleanOfflineQuote(item) {
    return {
      hitokoto: this.cleanHeroTitle(item?.hitokoto),
      from: typeof item?.from === 'string' ? item.from.slice(0, 100) : '',
      from_who: typeof item?.from_who === 'string' ? item.from_who.slice(0, 100) : '',
      uuid: typeof item?.uuid === 'string' && /^[0-9a-f-]{36}$/i.test(item.uuid) ? item.uuid : ''
    };
  },

  async applyOfflinePack(data, { replace, validateImages }) {
    if (data?.type !== 'yijianshufang-offline-pack' || data.version !== 1 ||
        !Array.isArray(data.images) || !Array.isArray(data.heroQuotes)) {
      throw new Error('Invalid offline pack');
    }
    const result = { images: 0, heroQuotes: 0 };
    const candidates = data.images.filter(value => this.isOfflineImage(value)).slice(0, 10);
    let existing = [];
    try { existing = (await IDB.get('bg_blobs')) || []; } catch (e) { /* 导入时再报告失败 */ }
    if (candidates.length && (replace || !Array.isArray(existing) || !existing.length)) {
      const valid = validateImages
        ? (await Promise.all(candidates.map(value => this.testImageData(value)))) : candidates.map(() => true);
      const blobs = [];
      for (let i = 0; i < candidates.length; i++) {
        if (!valid[i]) continue;
        try { blobs.push(await BlobUtil.dataUrlToBlob(candidates[i])); } catch (e) { /* 跳过损坏图片 */ }
      }
      if (blobs.length) {
        await IDB.set('bg_blobs', blobs);
        await Storage.setAll({
          bg_last_fetch: this.backgroundDateKey(),
          bg_refresh_applied: this.backgroundRefreshRequest
        });
        result.images = blobs.length;
      }
    }
    const seen = new Set();
    const quotes = data.heroQuotes.map(item => this.cleanOfflineQuote(item)).filter(item => {
      if (!this.isHeroTitleUsable(item.hitokoto) || seen.has(item.hitokoto)) return false;
      seen.add(item.hitokoto);
      return true;
    }).slice(0, 8);
    if (quotes.length && (replace || !this.getHeroTitlePool().length)) {
      try {
        localStorage.setItem('hero_quote_pool', JSON.stringify(quotes));
        localStorage.removeItem('hero_quote_cache');
        localStorage.removeItem('hero_quote_last_shown');
        result.heroQuotes = quotes.length;
      } catch (e) { /* 本地存储不可用 */ }
    }
    return result;
  },

  // ============== 通用工具 ==============
  downloadJson(payload, prefix, okMsg, exactName = '') {
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const ts = new Date();
    const pad = n => String(n).padStart(2, '0');
    a.download = exactName || `${prefix}_${ts.getFullYear()}${pad(ts.getMonth()+1)}${pad(ts.getDate())}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    this.toast(okMsg, 'ok');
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

  // ============== 右键菜单 ==============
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
        item.innerHTML = `<span style="width:14px;text-align:center;">${it.icon || ''}</span><span>${this.escapeHtml(it.label)}</span>`;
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
  },

  escapeHtml(s) {
    if (!s) return '';
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
};

document.addEventListener('DOMContentLoaded', () => App.init());
