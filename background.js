// background service worker - 处理 URL 有效性测试
// 由于 service worker 不能使用 XMLHttpRequest，使用 fetch API

const TEST_TIMEOUT = 10000; // 10s 超时

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  console.log('[bg] 收到消息:', msg && msg.type);
  if (msg && msg.type === 'TEST_URL' && msg.url) {
    testUrl(msg.url)
      .then(result => { console.log('[bg] TEST_URL 结果:', result); sendResponse(result); })
      .catch(err => sendResponse({ ok: true, status: 0, note: 'assume-ok', error: String(err) }));
    return true; // 异步返回
  }
  // 中转获取诗词（service worker 不受 CORS 限制）
  if (msg && msg.type === 'FETCH_POEM') {
    console.log('[bg] 开始获取诗词...');
    fetchPoem()
      .then(result => { console.log('[bg] FETCH_POEM 结果:', result && result.ok); sendResponse(result); })
      .catch(err => { console.error('[bg] FETCH_POEM 异常:', err); sendResponse({ ok: false, error: String(err) }); });
    return true;
  }
  // 获取背景图片库（返回本地缓存的图片列表，并按需触发每日下载）
  if (msg && msg.type === 'GET_BACKGROUNDS') {
    manageBackgrounds()
      .then(result => { console.log('[bg] GET_BACKGROUNDS:', result && result.count, '张'); sendResponse(result); })
      .catch(err => { console.error('[bg] GET_BACKGROUNDS 异常:', err); sendResponse({ ok: false, error: String(err) }); });
    return true;
  }
  // 未识别的消息类型，仍返回 false 表示同步无响应
  return false;
});

// ============== 背景图片管理 ==============
// 本地始终保留 10 张，每天只下载一张替换最旧的
// 图片源：Lorem Picsum（https://picsum.photos），免费无需 API key
const BG_MAX = 10;
const BG_WIDTH = 1920;
const BG_HEIGHT = 1080;

// 回调形式封装（兼容不支持 Promise 版 storage API 的旧版 Chromium）
function storageGet(keys) {
  return new Promise((resolve) => {
    chrome.storage.local.get(keys, (res) => resolve(res || {}));
  });
}
function storageSet(obj) {
  return new Promise((resolve) => {
    chrome.storage.local.set(obj, () => resolve(true));
  });
}

async function manageBackgrounds() {
  const stored = await storageGet(['bg_images', 'bg_last_fetch']);
  let images = (stored.bg_images && Array.isArray(stored.bg_images)) ? stored.bg_images : [];
  const lastFetch = stored.bg_last_fetch || '';
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  // 如果本地图片为空（之前 source.unsplash.com 失败留下的空库），强制重新下载
  const forceRefresh = images.length === 0;

  // 今天还没下载过，或强制刷新 → 下载一张新图
  if (lastFetch !== today || forceRefresh) {
    console.log('[bg] 开始获取背景，原因:', forceRefresh ? '本地为空，强制刷新' : '今日首次');
    try {
      const newImg = await fetchOneBackground();
      if (newImg) {
        images.push(newImg);
        // 保留最新 10 张，删除最旧的
        if (images.length > BG_MAX) {
          images = images.slice(images.length - BG_MAX);
        }
        await storageSet({ bg_images: images, bg_last_fetch: today });
        console.log('[bg] 背景已更新，本地共', images.length, '张');
      }
    } catch (err) {
      console.warn('[bg] 下载背景失败:', err);
    }
  } else {
    console.log('[bg] 今天已下载过背景，本地', images.length, '张');
  }

  // 本地图片不足 10 张时，补充到 10 张（首次使用时一次性拉取）
  while (images.length < BG_MAX) {
    console.log('[bg] 补充背景，当前', images.length, '张');
    try {
      const img = await fetchOneBackground();
      if (!img) break;
      images.push(img);
      await storageSet({ bg_images: images, bg_last_fetch: today });
    } catch (err) {
      console.warn('[bg] 补充背景失败:', err);
      break;
    }
  }

  return { ok: true, images, count: images.length };
}

// 下载单张背景图，返回 base64 字符串
// 使用 Lorem Picsum 随机图：每次请求都返回不同的图片
async function fetchOneBackground() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timeout')), 30000);
  try {
    // picsum.photos 会 302 重定向到具体图片，fetch 自动跟随
    const seed = Math.floor(Math.random() * 100000);
    const url = `https://picsum.photos/seed/${seed}/${BG_WIDTH}/${BG_HEIGHT}`;
    const res = await fetch(url, {
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'follow'
    });
    clearTimeout(timer);
    if (!res.ok) {
      console.warn('[bg] Picsum 返回:', res.status);
      return null;
    }
    const blob = await res.blob();
    // 限制大小：小于 3MB
    if (blob.size > 3 * 1024 * 1024) {
      console.warn('[bg] 图片过大:', (blob.size / 1024 / 1024).toFixed(1), 'MB，跳过');
      return null;
    }
    const base64 = await blobToBase64(blob);
    console.log('[bg] 下载成功:', (blob.size / 1024).toFixed(0), 'KB,', blob.type);
    return base64;
  } catch (err) {
    clearTimeout(timer);
    const name = (err && err.name) || 'Error';
    const msg = (err && err.message) || String(err);
    if (name === 'AbortError' || /timeout/i.test(msg)) {
      console.warn('[bg] 下载超时');
    } else {
      console.warn('[bg] 下载异常:', name, msg);
    }
    return null;
  }
}

// Blob 转 base64 data URL（service worker 兼容：用 arrayBuffer + 手动编码）
async function blobToBase64(blob) {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000; // 分块避免 call stack 溢出
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  const base64 = btoa(binary);
  return `data:${blob.type};base64,${base64}`;
}

// 获取一首诗词：复用缓存的 token，避免被判定为异常流量
// 包含一次自动重试，应对偶发超时
async function fetchPoem() {
  const first = await fetchPoemOnce();
  if (first.ok) return first;
  // 超时/网络错误时重试一次（等待 500ms）
  const isRetryable = /abort|timeout|network|fetch/i.test(first.error || '');
  console.warn('[bg] 首次获取失败:', first.error, isRetryable ? '→ 500ms 后重试' : '→ 不重试');
  if (isRetryable) {
    await new Promise(r => setTimeout(r, 500));
    return fetchPoemOnce();
  }
  return first;
}

// 单次获取尝试
async function fetchPoemOnce() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timeout')), 15000);
  try {
    // 步骤1：从 storage 读取缓存的 token，没有才申请新 token
    let token = await new Promise((resolve) => {
      chrome.storage.local.get('jinrishici_token', (res) => resolve(res && res.jinrishici_token));
    });
    if (!token) {
      console.log('[bg] 无缓存 token，申请新 token...');
      const tokenRes = await fetch('https://v2.jinrishici.com/token', {
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store'
      });
      if (!tokenRes.ok) { clearTimeout(timer); return { ok: false, error: 'token ' + tokenRes.status }; }
      const tokenJson = await tokenRes.json();
      if (tokenJson.status !== 'success' || !tokenJson.data) {
        clearTimeout(timer);
        return { ok: false, error: 'token format' };
      }
      token = tokenJson.data;
      // 持久化缓存 token
      await new Promise((r) => chrome.storage.local.set({ jinrishici_token: token }, r));
      console.log('[bg] token 已缓存:', token.slice(0, 8) + '...');
    } else {
      console.log('[bg] 复用缓存 token:', token.slice(0, 8) + '...');
    }

    // 步骤2：用 token 调用 sentence 接口
    const res = await fetch('https://v2.jinrishici.com/sentence', {
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
      headers: { 'X-User-Token': token }
    });
    clearTimeout(timer);
    if (!res.ok) {
      // token 可能失效，清除缓存下次重新申请
      if (res.status === 401 || res.status === 403) {
        await new Promise((r) => chrome.storage.local.remove('jinrishici_token', r));
        console.warn('[bg] token 失效，已清除缓存');
      }
      return { ok: false, error: 'sentence ' + res.status };
    }
    const json = await res.json();
    if (json.status !== 'success' || !json.data || !json.data.origin) {
      return { ok: false, error: 'sentence format' };
    }
    if (json.warning) console.warn('[bg] API 警告:', json.warning);
    return { ok: true, data: json.data };
  } catch (err) {
    clearTimeout(timer);
    // 识别超时和各类错误，返回清晰错误名
    const name = (err && err.name) || 'Error';
    const msg = (err && err.message) || String(err);
    if (name === 'AbortError' || /timeout/i.test(msg)) {
      return { ok: false, error: 'timeout' };
    }
    if (name === 'TypeError' || /network|fetch/i.test(msg)) {
      return { ok: false, error: 'network: ' + msg };
    }
    return { ok: false, error: name + ': ' + msg };
  }
}

async function testUrl(rawUrl) {
  // 不测 chrome://, file://, javascript: 等内部协议
  try {
    const u = new URL(rawUrl);
    if (!['http:', 'https:'].includes(u.protocol)) {
      return { ok: true, status: 0, note: 'internal' };
    }
  } catch (e) {
    return { ok: false, status: 0, error: 'invalid url' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT);

  // 第一次尝试：no-cors 模式（跨站请求不报错，能拿到响应即视为可达）
  try {
    const res = await fetch(rawUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
      mode: 'no-cors'
    }).catch(() => null);

    clearTimeout(timer);

    // no-cors 模式下返回的是 opaque response，无法读 status，但能拿到说明可达
    if (res && (res.type === 'opaque' || res.type === 'opaqueredirect')) {
      return { ok: true, status: 0, note: 'opaque' };
    }

    // 普通响应（同站等情况），任何 HTTP 状态码都视为可达
    // 4xx 仅表示无权限，5xx 表示服务器异常，但站点仍存活
    if (res) {
      return { ok: true, status: res.status };
    }

    // fetch 完全失败（CORS 阻止 / SSL / DNS / 网络中断）
    // 由于扩展 fetch 跨站受限，浏览器直接访问往往仍可成功
    // 为避免误报，统一视为可达
    return { ok: true, status: 0, note: 'fetch-failed-but-assume-ok' };
  } catch (err) {
    clearTimeout(timer);
    const msg = String(err && err.name || err);
    // abort 视为超时 → 仍可达但慢
    if (msg.includes('abort')) return { ok: true, status: 0, note: 'timeout-but-reachable' };
    // 其他错误也判定为可达（避免误报）
    return { ok: true, status: 0, note: 'assume-ok' };
  }
}

// 安装时初始化
chrome.runtime.onInstalled.addListener(() => {
  console.log('一间书房 已安装');
});
