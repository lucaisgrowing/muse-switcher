// Muse Account Switcher — service worker
// 快照/恢复 muse.ai 的登录态：cookies + localStorage + sessionStorage (+ 可选 IndexedDB)

const PROFILES_KEY = 'profiles';
const SETTINGS_KEY = 'settings';

const DEFAULT_SETTINGS = {
  // 需要快照 cookie 的域名。muse.ai 的 session 跨 muse.ai / auth.muse.ai，
  // 登录链路还会经过 facebook.com（Meta 账号体系），但那是 optional 权限，默认不碰。
  domains: ['muse.ai'],
  // 想把 Meta 账号态一起带走时打开（需先在设置里授权 facebook.com）
  includeMeta: false,
  // IndexedDB 实验性支持：Meta 的前端会往 IndexedDB 塞缓存，
  // 但里面可能有 Blob 这类无法 JSON 序列化的值，所以默认关。
  includeIndexedDB: false,
  clearIndexedDBOnSwitch: false,
};

const META_DOMAINS = ['facebook.com', 'meta.ai'];
const STORAGE_ORIGINS = ['https://muse.ai', 'https://auth.muse.ai'];
const MUSE_URL_RE = /^https:\/\/([a-z0-9-]+\.)*muse\.ai(\/|$)/i;

async function getSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(stored[SETTINGS_KEY] || {}) };
}

async function setSettings(patch) {
  const next = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}

async function getProfiles() {
  const stored = await chrome.storage.local.get(PROFILES_KEY);
  return stored[PROFILES_KEY] || {};
}

async function putProfiles(profiles) {
  await chrome.storage.local.set({ [PROFILES_KEY]: profiles });
}

async function activeDomains() {
  const settings = await getSettings();
  return settings.includeMeta ? [...settings.domains, ...META_DOMAINS] : settings.domains;
}

// ---------------------------------------------------------------- cookies

// cookies.getAll 默认只返回未分区的 cookie，分区 cookie 要显式带 partitionKey 查。
async function collectCookies(domains) {
  const seen = new Map();
  const queries = [];
  for (const domain of domains) {
    queries.push({ domain });
    queries.push({ domain, partitionKey: { topLevelSite: 'https://muse.ai' } });
  }
  for (const query of queries) {
    let found = [];
    try {
      found = await chrome.cookies.getAll(query);
    } catch (err) {
      // 旧版 Chrome 不认 partitionKey，忽略
      continue;
    }
    for (const cookie of found) {
      const partition = cookie.partitionKey ? JSON.stringify(cookie.partitionKey) : '';
      seen.set(`${cookie.domain}|${cookie.path}|${cookie.name}|${partition}`, cookie);
    }
  }
  return [...seen.values()];
}

function cookieUrl(cookie) {
  const host = cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain;
  return `${cookie.secure ? 'https' : 'http'}://${host}${cookie.path || '/'}`;
}

async function restoreCookies(cookies) {
  let ok = 0;
  const failed = [];
  for (const cookie of cookies) {
    const details = {
      url: cookieUrl(cookie),
      name: cookie.name,
      value: cookie.value,
      path: cookie.path,
      secure: cookie.secure,
      httpOnly: cookie.httpOnly,
      sameSite: cookie.sameSite || 'unspecified',
      storeId: cookie.storeId,
    };
    // __Host- 前缀的 cookie 不能带 domain，必须 hostOnly；非 hostOnly 的才给 domain。
    if (!cookie.hostOnly && !cookie.name.startsWith('__Host-')) {
      details.domain = cookie.domain;
    }
    if (!cookie.session && cookie.expirationDate) {
      details.expirationDate = cookie.expirationDate;
    }
    if (cookie.partitionKey) {
      details.partitionKey = cookie.partitionKey;
    }
    try {
      const result = await chrome.cookies.set(details);
      if (result) ok += 1;
      else failed.push(cookie.name);
    } catch (err) {
      failed.push(`${cookie.name} (${err.message})`);
    }
  }
  return { ok, failed };
}

async function clearCookies(domains) {
  const cookies = await collectCookies(domains);
  for (const cookie of cookies) {
    const details = {
      url: cookieUrl(cookie),
      name: cookie.name,
      storeId: cookie.storeId,
    };
    if (cookie.partitionKey) details.partitionKey = cookie.partitionKey;
    try {
      await chrome.cookies.remove(details);
    } catch (err) {
      // 不中断整轮清理
    }
  }
  return cookies.length;
}

// ------------------------------------------------------- local/sessionStorage

// 注入到页面里跑的函数，只能访问所在 tab 的 origin。
function dumpWebStorage() {
  const grab = (store) => {
    const out = {};
    try {
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        out[key] = store.getItem(key);
      }
    } catch (err) {
      return { __error: err.message };
    }
    return out;
  };
  return { local: grab(window.localStorage), session: grab(window.sessionStorage) };
}

function applyWebStorage(payload) {
  const write = (store, data) => {
    try {
      store.clear();
    } catch (err) {
      /* ignore */
    }
    if (!data || data.__error) return 0;
    let n = 0;
    for (const [key, value] of Object.entries(data)) {
      try {
        store.setItem(key, value);
        n += 1;
      } catch (err) {
        /* 配额或只读，跳过 */
      }
    }
    return n;
  };
  return {
    local: write(window.localStorage, payload && payload.local),
    session: write(window.sessionStorage, payload && payload.session),
  };
}

async function dumpIndexedDB() {
  if (!window.indexedDB || !indexedDB.databases) return { __error: 'unsupported' };
  const out = {};
  let infos = [];
  try {
    infos = await indexedDB.databases();
  } catch (err) {
    return { __error: err.message };
  }
  for (const info of infos) {
    if (!info.name) continue;
    try {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(info.name);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('blocked'));
      });
      const stores = {};
      for (const storeName of Array.from(db.objectStoreNames)) {
        try {
          const tx = db.transaction(storeName, 'readonly');
          const objectStore = tx.objectStore(storeName);
          const [keys, values] = await Promise.all([
            new Promise((res, rej) => {
              const r = objectStore.getAllKeys();
              r.onsuccess = () => res(r.result);
              r.onerror = () => rej(r.error);
            }),
            new Promise((res, rej) => {
              const r = objectStore.getAll();
              r.onsuccess = () => res(r.result);
              r.onerror = () => rej(r.error);
            }),
          ]);
          stores[storeName] = {
            keyPath: objectStore.keyPath,
            autoIncrement: objectStore.autoIncrement,
            // getAll 的结果要跨 executeScript 边界回传，会走 JSON 序列化，
            // Blob/File 这类值会变成 {}，所以这里只能算 best-effort。
            records: keys.map((key, i) => ({ key, value: values[i] })),
          };
        } catch (err) {
          stores[storeName] = { __error: err.message };
        }
      }
      out[info.name] = { version: db.version, stores };
      db.close();
    } catch (err) {
      out[info.name] = { __error: err.message };
    }
  }
  return out;
}

async function applyIndexedDB(payload) {
  if (!payload || payload.__error || !window.indexedDB) return 0;
  let restored = 0;
  for (const [dbName, dbData] of Object.entries(payload)) {
    if (!dbData || dbData.__error) continue;
    try {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(dbName, dbData.version);
        req.onupgradeneeded = () => {
          const target = req.result;
          for (const [storeName, store] of Object.entries(dbData.stores || {})) {
            if (store.__error || target.objectStoreNames.contains(storeName)) continue;
            const opts = {};
            if (store.keyPath !== null && store.keyPath !== undefined) opts.keyPath = store.keyPath;
            if (store.autoIncrement) opts.autoIncrement = true;
            target.createObjectStore(storeName, opts);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('blocked'));
      });
      for (const [storeName, store] of Object.entries(dbData.stores || {})) {
        if (store.__error || !db.objectStoreNames.contains(storeName)) continue;
        try {
          const tx = db.transaction(storeName, 'readwrite');
          const objectStore = tx.objectStore(storeName);
          objectStore.clear();
          for (const record of store.records || []) {
            // keyPath 存在时 key 由值本身带，不能再显式传
            if (store.keyPath !== null && store.keyPath !== undefined) objectStore.put(record.value);
            else objectStore.put(record.value, record.key);
            restored += 1;
          }
          await new Promise((res) => {
            tx.oncomplete = res;
            tx.onerror = res;
            tx.onabort = res;
          });
        } catch (err) {
          /* 跳过这个 store */
        }
      }
      db.close();
    } catch (err) {
      /* 跳过这个 db */
    }
  }
  return restored;
}

// ------------------------------------------------------------------ tabs

async function findMuseTab() {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (active && MUSE_URL_RE.test(active.url || '')) return active;
  const tabs = await chrome.tabs.query({ url: 'https://*.muse.ai/*' });
  return tabs[0] || null;
}

async function runInTab(tabId, func, args = []) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func,
    args,
    world: 'ISOLATED', // localStorage 按 origin 共享，不需要 MAIN world
  });
  return result ? result.result : null;
}

async function snapshotStorage(tab, includeIndexedDB) {
  if (!tab) return { web: null, idb: null, origin: null, skipped: 'no-muse-tab' };
  const web = await runInTab(tab.id, dumpWebStorage);
  const idb = includeIndexedDB ? await runInTab(tab.id, dumpIndexedDB) : null;
  return { web, idb, origin: new URL(tab.url).origin, skipped: null };
}

async function clearBrowsingStorage(includeIndexedDB) {
  const options = { origins: STORAGE_ORIGINS };
  const types = { localStorage: true, cacheStorage: true };
  if (includeIndexedDB) types.indexedDB = true;
  try {
    await chrome.browsingData.remove(options, types);
    return true;
  } catch (err) {
    return false;
  }
}

// --------------------------------------------------------------- operations

async function doSave(name, note) {
  const settings = await getSettings();
  const domains = await activeDomains();
  const tab = await findMuseTab();
  const cookies = await collectCookies(domains);
  const storage = await snapshotStorage(tab, settings.includeIndexedDB);

  const profiles = await getProfiles();
  const id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  profiles[id] = {
    id,
    name: name || `账号 ${Object.keys(profiles).length + 1}`,
    note: note || '',
    savedAt: Date.now(),
    domains,
    cookies,
    storage,
  };
  await putProfiles(profiles);
  return {
    id,
    cookieCount: cookies.length,
    localKeys: storage.web && storage.web.local ? Object.keys(storage.web.local).length : 0,
    sessionKeys: storage.web && storage.web.session ? Object.keys(storage.web.session).length : 0,
    warning: storage.skipped === 'no-muse-tab'
      ? '没有打开的 muse.ai 标签页，只存了 cookie，localStorage 没抓到'
      : null,
  };
}

async function doSwitch(id) {
  const profiles = await getProfiles();
  const profile = profiles[id];
  if (!profile) return { error: '档案不存在' };

  const settings = await getSettings();
  const domains = profile.domains && profile.domains.length ? profile.domains : await activeDomains();

  await clearCookies(domains);
  await clearBrowsingStorage(settings.clearIndexedDBOnSwitch);

  const { ok, failed } = await restoreCookies(profile.cookies || []);

  let tab = await findMuseTab();
  if (!tab) {
    tab = await chrome.tabs.create({ url: 'https://muse.ai/' });
    return { ok, failed, openedTab: true, note: '新开了标签页；localStorage 没恢复，若没自动登录请再切一次' };
  }

  if (profile.storage && profile.storage.web) {
    await runInTab(tab.id, applyWebStorage, [profile.storage.web]);
  }
  if (settings.includeIndexedDB && profile.storage && profile.storage.idb) {
    await runInTab(tab.id, applyIndexedDB, [profile.storage.idb]);
  }
  await chrome.tabs.reload(tab.id);
  return { ok, failed, openedTab: false };
}

async function doInspect() {
  const domains = await activeDomains();
  const cookies = await collectCookies(domains);
  const tab = await findMuseTab();
  const web = tab ? await runInTab(tab.id, dumpWebStorage) : null;
  return {
    tabUrl: tab ? tab.url : null,
    cookies: cookies.map((c) => ({
      name: c.name,
      domain: c.domain,
      path: c.path,
      httpOnly: c.httpOnly,
      secure: c.secure,
      session: c.session,
      sameSite: c.sameSite,
      partitioned: Boolean(c.partitionKey),
      valueLength: (c.value || '').length,
    })),
    localKeys: web && web.local && !web.local.__error ? Object.keys(web.local) : [],
    sessionKeys: web && web.session && !web.session.__error ? Object.keys(web.session) : [],
  };
}

// ------------------------------------------------------------------ router

const handlers = {
  list: async () => {
    const profiles = await getProfiles();
    const settings = await getSettings();
    const tab = await findMuseTab();
    return {
      profiles: Object.values(profiles)
        .map((p) => ({
          id: p.id,
          name: p.name,
          note: p.note,
          savedAt: p.savedAt,
          cookieCount: (p.cookies || []).length,
        }))
        .sort((a, b) => b.savedAt - a.savedAt),
      settings,
      hasMuseTab: Boolean(tab),
    };
  },
  save: ({ name, note }) => doSave(name, note),
  switch: ({ id }) => doSwitch(id),
  remove: async ({ id }) => {
    const profiles = await getProfiles();
    delete profiles[id];
    await putProfiles(profiles);
    return { removed: true };
  },
  rename: async ({ id, name, note }) => {
    const profiles = await getProfiles();
    if (!profiles[id]) return { error: '档案不存在' };
    if (typeof name === 'string' && name.trim()) profiles[id].name = name.trim();
    if (typeof note === 'string') profiles[id].note = note;
    await putProfiles(profiles);
    return { renamed: true };
  },
  update: async ({ id }) => {
    // 覆盖保存：用当前浏览器状态刷新已有档案
    const profiles = await getProfiles();
    const existing = profiles[id];
    if (!existing) return { error: '档案不存在' };
    const result = await doSave(existing.name, existing.note);
    const refreshed = await getProfiles();
    refreshed[id] = { ...refreshed[result.id], id, name: existing.name, note: existing.note };
    delete refreshed[result.id];
    await putProfiles(refreshed);
    return { ...result, id };
  },
  logout: async () => {
    const domains = await activeDomains();
    const settings = await getSettings();
    const n = await clearCookies(domains);
    await clearBrowsingStorage(settings.clearIndexedDBOnSwitch);
    const tab = await findMuseTab();
    if (tab) await chrome.tabs.reload(tab.id);
    return { cleared: n };
  },
  exportAll: async () => ({ data: { profiles: await getProfiles(), settings: await getSettings() } }),
  importAll: async ({ data, replace }) => {
    if (!data || typeof data !== 'object' || !data.profiles) return { error: 'JSON 格式不对' };
    const incoming = data.profiles;
    const profiles = replace ? {} : await getProfiles();
    let n = 0;
    for (const [key, value] of Object.entries(incoming)) {
      if (!value || !value.id) continue;
      profiles[key] = value;
      n += 1;
    }
    await putProfiles(profiles);
    return { imported: n };
  },
  settings: ({ patch }) => (patch ? setSettings(patch) : getSettings()),
  inspect: () => doInspect(),
  grantMeta: async () => {
    const granted = await chrome.permissions.request({
      origins: ['https://*.facebook.com/*', 'https://*.meta.ai/*'],
    });
    if (granted) await setSettings({ includeMeta: true });
    return { granted };
  },
};

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const handler = handlers[msg && msg.type];
  if (!handler) {
    sendResponse({ error: `未知操作: ${msg && msg.type}` });
    return false;
  }
  handler(msg.payload || {})
    .then((result) => sendResponse(result))
    .catch((err) => sendResponse({ error: err.message }));
  return true; // 异步响应
});
