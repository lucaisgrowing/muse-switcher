const $ = (id) => document.getElementById(id);

function send(type, payload = {}) {
  return chrome.runtime.sendMessage({ type, payload });
}

let statusTimer = null;
function status(text, isError = false, sticky = false) {
  const el = $('status');
  el.textContent = text;
  el.classList.toggle('err', isError);
  el.hidden = !text;
  clearTimeout(statusTimer);
  if (text && !sticky) {
    statusTimer = setTimeout(() => {
      el.hidden = true;
    }, 4200);
  }
}

function timeAgo(ts) {
  const mins = Math.floor((Date.now() - ts) / 60000);
  if (mins < 1) return '刚刚';
  if (mins < 60) return `${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
}

function render(state) {
  const list = $('profiles');
  list.textContent = '';
  $('empty').hidden = state.profiles.length > 0;
  $('tab-hint').hidden = state.hasMuseTab;

  for (const profile of state.profiles) {
    const li = document.createElement('li');

    const info = document.createElement('div');
    info.className = 'p-info';
    const name = document.createElement('span');
    name.className = 'p-name';
    name.textContent = profile.name;
    const meta = document.createElement('span');
    meta.className = 'p-meta';
    meta.textContent = `${profile.cookieCount} cookie · ${timeAgo(profile.savedAt)}`;
    info.append(name, meta);

    const actions = document.createElement('div');
    actions.className = 'p-actions';
    actions.append(
      button('切换', 'primary', () => doSwitch(profile)),
      button('↻', 'ghost', () => doUpdate(profile), '用当前状态覆盖保存'),
      button('✎', 'ghost', () => doRename(profile), '重命名'),
      button('✕', 'ghost danger', () => doRemove(profile), '删除'),
    );

    li.append(info, actions);
    list.append(li);
  }

  $('opt-meta').checked = Boolean(state.settings.includeMeta);
  $('opt-idb').checked = Boolean(state.settings.includeIndexedDB);
  $('opt-clear-idb').checked = Boolean(state.settings.clearIndexedDBOnSwitch);
}

function button(label, className, onClick, title) {
  const el = document.createElement('button');
  el.textContent = label;
  el.className = className;
  if (title) el.title = title;
  el.addEventListener('click', onClick);
  return el;
}

async function refresh() {
  const state = await send('list');
  if (state.error) return status(state.error, true);
  render(state);
  return state;
}

async function doSwitch(profile) {
  status(`正在切到「${profile.name}」…`, false, true);
  const result = await send('switch', { id: profile.id });
  if (result.error) return status(result.error, true);
  const failedNote = result.failed && result.failed.length
    ? `，${result.failed.length} 个 cookie 没写进去`
    : '';
  status(`${result.note || `已恢复 ${result.ok} 个 cookie${failedNote}，页面已刷新`}`);
  window.close();
}

async function doUpdate(profile) {
  if (!confirm(`用当前浏览器状态覆盖「${profile.name}」？`)) return;
  const result = await send('update', { id: profile.id });
  if (result.error) return status(result.error, true);
  await refresh();
  status(result.warning || `已更新「${profile.name}」：${result.cookieCount} 个 cookie`);
}

async function doRename(profile) {
  const name = prompt('新名字', profile.name);
  if (!name || !name.trim()) return;
  const result = await send('rename', { id: profile.id, name });
  if (result.error) return status(result.error, true);
  await refresh();
}

async function doRemove(profile) {
  if (!confirm(`删除「${profile.name}」？删掉后要重新收验证码才能登回去。`)) return;
  await send('remove', { id: profile.id });
  await refresh();
  status('已删除');
}

$('btn-save').addEventListener('click', async () => {
  const input = $('new-name');
  const result = await send('save', { name: input.value.trim() });
  if (result.error) return status(result.error, true);
  input.value = '';
  await refresh();
  status(result.warning
    || `已保存：${result.cookieCount} 个 cookie、${result.localKeys} 个 localStorage 键`,
  Boolean(result.warning));
});

$('new-name').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('btn-save').click();
});

$('btn-logout').addEventListener('click', async () => {
  if (!confirm('清空 muse.ai 的所有 cookie 和本地存储？保存过的档案不受影响。')) return;
  const result = await send('logout');
  if (result.error) return status(result.error, true);
  status(`已清掉 ${result.cleared} 个 cookie`);
});

$('btn-export').addEventListener('click', async () => {
  const result = await send('exportAll');
  if (result.error) return status(result.error, true);
  const blob = new Blob([JSON.stringify(result.data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 10);
  const a = document.createElement('a');
  a.href = url;
  a.download = `muse-accounts-${stamp}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  status('已导出（文件含明文 session，注意保管）');
});

$('btn-import').addEventListener('click', () => $('file-import').click());

$('file-import').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const result = await send('importAll', { data, replace: false });
    if (result.error) return status(result.error, true);
    await refresh();
    status(`导入了 ${result.imported} 个档案`);
  } catch (err) {
    status(`导入失败：${err.message}`, true);
  } finally {
    event.target.value = '';
  }
});

$('open-muse').addEventListener('click', async (e) => {
  e.preventDefault();
  await chrome.tabs.create({ url: 'https://muse.ai/' });
  window.close();
});

// ---- 设置页

$('tab-settings').addEventListener('click', () => {
  $('view-main').hidden = true;
  $('view-settings').hidden = false;
});

$('back').addEventListener('click', () => {
  $('view-settings').hidden = true;
  $('view-main').hidden = false;
});

$('opt-meta').addEventListener('change', async (e) => {
  if (e.target.checked) {
    const result = await send('grantMeta');
    if (!result.granted) {
      e.target.checked = false;
      return status('没授权 facebook.com / meta.ai，没开启', true);
    }
    return status('已开启。注意：切换时会连 Meta 的登录态一起换');
  }
  await send('settings', { patch: { includeMeta: false } });
  return status('已关闭');
});

$('opt-idb').addEventListener('change', async (e) => {
  await send('settings', { patch: { includeIndexedDB: e.target.checked } });
  status(e.target.checked ? '已开启 IndexedDB 快照' : '已关闭');
});

$('opt-clear-idb').addEventListener('change', async (e) => {
  await send('settings', { patch: { clearIndexedDBOnSwitch: e.target.checked } });
  status(e.target.checked ? '切换时会清空 IndexedDB' : '已关闭');
});

$('btn-inspect').addEventListener('click', async () => {
  const result = await send('inspect');
  const out = $('inspect-out');
  out.hidden = false;
  if (result.error) {
    out.textContent = result.error;
    return;
  }
  const lines = [`tab: ${result.tabUrl || '(没有 muse.ai 标签页)'}`, '', `cookies (${result.cookies.length}):`];
  for (const c of result.cookies) {
    const flags = [
      c.httpOnly ? 'httpOnly' : null,
      c.secure ? 'secure' : null,
      c.session ? 'session' : 'persistent',
      c.partitioned ? 'partitioned' : null,
    ].filter(Boolean).join(',');
    lines.push(`  ${c.domain}${c.path} ${c.name} (${c.valueLength}B) [${flags}]`);
  }
  lines.push('', `localStorage (${result.localKeys.length}): ${result.localKeys.join(', ') || '—'}`);
  lines.push('', `sessionStorage (${result.sessionKeys.length}): ${result.sessionKeys.join(', ') || '—'}`);
  out.textContent = lines.join('\n');
});

refresh();
