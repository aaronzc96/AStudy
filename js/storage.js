// 简易本地存储封装（基于 chrome.storage.local）
const Storage = {
  get(key) {
    return new Promise((resolve) => {
      chrome.storage.local.get(key, (res) => resolve(res[key]));
    });
  },
  set(key, value) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [key]: value }, () => resolve(true));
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
  // 书签状态缓存：{ [url]: 'ok' | 'err' | 'testing' | timestamp }
  async getStatusMap() {
    return (await this.get('bm_status_map')) || {};
  },
  async setStatusMap(map) {
    return this.set('bm_status_map', map);
  },
  async getSetting(key, defVal) {
    const all = (await this.get('settings')) || {};
    return key in all ? all[key] : defVal;
  },
  async setSetting(key, val) {
    const all = (await this.get('settings')) || {};
    all[key] = val;
    return this.set('settings', all);
  }
};
