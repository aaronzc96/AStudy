// 简易本地存储封装（基于 chrome.storage.local）
const Storage = {
  get(key) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(key, (res) => {
          if (chrome.runtime.lastError) {
            console.warn('[storage] get 失败:', chrome.runtime.lastError.message);
            resolve(undefined);
            return;
          }
          resolve(res ? res[key] : undefined);
        });
      } catch (e) { console.warn('[storage] get 异常:', e); resolve(undefined); }
    });
  },
  set(key, value) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set({ [key]: value }, () => {
          if (chrome.runtime.lastError) {
            console.warn('[storage] set 失败:', chrome.runtime.lastError.message);
            resolve(false);
            return;
          }
          resolve(true);
        });
      } catch (e) { console.warn('[storage] set 异常:', e); resolve(false); }
    });
  },
  // ===== 多键读写（回调形式封装，兼容不支持 Promise 版 storage API 的旧版 Chromium）=====
  getAll(keys) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(keys, (res) => {
          if (chrome.runtime.lastError) {
            console.warn('[storage] get 失败:', chrome.runtime.lastError.message);
            resolve({});
            return;
          }
          resolve(res || {});
        });
      } catch (e) { console.warn('[storage] get 异常:', e); resolve({}); }
    });
  },
  setAll(obj) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set(obj, () => {
          if (chrome.runtime.lastError) {
            console.warn('[storage] set 失败:', chrome.runtime.lastError.message);
            resolve(false);
            return;
          }
          resolve(true);
        });
      } catch (e) { console.warn('[storage] set 异常:', e); resolve(false); }
    });
  },
  removeKey(key) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.remove(key, () => resolve(true));
      } catch (e) { console.warn('[storage] remove 异常:', e); resolve(false); }
    });
  },

  // ===== 设置项：写入 chrome.storage.sync 实现跨设备同步，本地作为兜底镜像 =====
  _syncGet(keys) {
    return new Promise((resolve) => {
      try {
        chrome.storage.sync.get(keys, (res) => {
          if (chrome.runtime.lastError) { resolve(null); return; }
          resolve(res || {});
        });
      } catch (e) { resolve(null); }
    });
  },
  _syncSet(obj) {
    return new Promise((resolve) => {
      try {
        chrome.storage.sync.set(obj, () => {
          if (chrome.runtime.lastError) { resolve(false); return; }
          resolve(true);
        });
      } catch (e) { resolve(false); }
    });
  },
  async getSetting(key, defVal) {
    // 优先读同步区；为空时回退本地（兼容升级前只存本地的旧数据）
    const synced = await this._syncGet('settings');
    if (synced && synced.settings && key in synced.settings) {
      return synced.settings[key];
    }
    const all = (await this.get('settings')) || {};
    return key in all ? all[key] : defVal;
  },
  async setSetting(key, val) {
    const all = (await this.get('settings')) || {};
    all[key] = val;
    await this.set('settings', all);
    const ok = await this._syncSet({ settings: all });
    if (!ok) console.warn('[storage] sync 写入失败（可能超配额），已保留本地');
    return ok;
  }
};
