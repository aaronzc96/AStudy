// background service worker - 诗词 API 中转（规避 CORS）
// 背景图由前端直接 fetch + IndexedDB 存储，不经过这里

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
function storageRemove(key) {
  return new Promise((resolve) => {
    chrome.storage.local.remove(key, () => resolve(true));
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'FETCH_POEM') {
    fetchPoem()
      .then(result => sendResponse(result))
      .catch(err => {
        console.error('[bg] FETCH_POEM 异常:', err);
        sendResponse({ ok: false, error: String(err) });
      });
    return true; // 异步返回
  }
  return false;
});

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
    let token = (await storageGet('jinrishici_token')).jinrishici_token;
    if (!token) {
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
      await storageSet({ jinrishici_token: token });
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
        await storageRemove('jinrishici_token');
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

// 安装时初始化
chrome.runtime.onInstalled.addListener(() => {
  console.log('一间书房 已安装');
});
