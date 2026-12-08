// IndexedDB 简易封装：背景图以 Blob 存储，替代 base64 塞进 chrome.storage.local
// 优点：读取无需解析大字符串、内存占用低、可配合 URL.createObjectURL 直接显示
const IDB = {
  DB_NAME: 'yijianshufang',
  STORE: 'kv',
  _dbPromise: null,

  open() {
    if (this._dbPromise) return this._dbPromise;
    this._dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(this.DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(this.STORE)) {
          req.result.createObjectStore(this.STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this._dbPromise;
  },

  _tx(mode, fn) {
    return new Promise((resolve, reject) => {
      this.open().then(db => {
        const tx = db.transaction(this.STORE, mode);
        const store = tx.objectStore(this.STORE);
        let request = null;
        try { request = fn(store); } catch (e) { reject(e); return; }
        tx.oncomplete = () => resolve(request ? request.result : undefined);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }).catch(reject);
    });
  },

  get(key) {
    return this._tx('readonly', store => store.get(key));
  },
  set(key, value) {
    return this._tx('readwrite', store => store.put(value, key));
  },
  remove(key) {
    return this._tx('readwrite', store => store.delete(key));
  }
};

// dataURL / Blob 工具
const BlobUtil = {
  // data:image/...;base64,xxx → Blob
  async dataUrlToBlob(dataUrl) {
    const res = await fetch(dataUrl);
    return res.blob();
  },
  // Blob → data:image/...;base64,xxx（导出用）
  blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
};
