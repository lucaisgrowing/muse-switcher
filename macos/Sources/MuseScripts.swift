import Foundation

enum MuseScripts {
  static func jsonString<T: Encodable>(_ value: T) -> String {
    let data = (try? JSONEncoder().encode(value)) ?? Data("{}".utf8)
    return String(data: data, encoding: .utf8) ?? "{}"
  }

  static func timezoneOverrideJs(_ tz: String) -> String {
    let tzJson = jsonString(tz)
    return """
    (() => {
      try {
        const tz = \(tzJson);
        if (!tz) return;
        const OrigDTF = Intl.DateTimeFormat;
        const PatchedDTF = function(locales, options) {
          const nextOpts = Object.assign({}, options || {});
          if (!nextOpts.timeZone) nextOpts.timeZone = tz;
          return new OrigDTF(locales, nextOpts);
        };
        PatchedDTF.prototype = OrigDTF.prototype;
        PatchedDTF.supportedLocalesOf = OrigDTF.supportedLocalesOf;
        Intl.DateTimeFormat = PatchedDTF;
      } catch (_) {}
    })();
    """
  }

  static let netHookInitJs: String = #"""
  (() => {
    try {
      if (window.__museNet && window.__museNet.installed) return;
      const state = { installed: true, seq: 0, entries: [], wsLastAt: 0, wsText: '', esLastAt: 0, esText: '' };
      window.__museNet = state;
      const TELEMETRY_RE = /google-analytics|googletagmanager|\/_mp\/|\/cdn-cgi\/rum|\/otlp\/|\/pixel\/|\/unread-count|\/consent\/status|\/client-ip|\.(?:js|css|png|jpg|jpeg|svg|woff2?|ico)(?:\?|$)/i;
      const pushEntry = (e) => { state.entries.push(e); if (state.entries.length > 40) state.entries.splice(0, state.entries.length - 40); };
      if (typeof window.fetch === 'function') {
        const origFetch = window.fetch.bind(window);
        window.fetch = function(input, init) {
          let url = '', method = 'GET';
          try {
            url = typeof input === 'string' ? input : (input && input.url ? String(input.url) : '');
            method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
          } catch (_) {}
          const p = origFetch(input, init);
          try {
            if (!url || TELEMETRY_RE.test(url)) return p;
            const startedAt = Date.now();
            const entry = { id: ++state.seq, url: url.slice(0, 220), method, startedAt, updatedAt: startedAt, status: 0, contentType: '', isStream: false, done: false, text: '', errorSnippet: '' };
            pushEntry(entry);
            p.then((resp) => {
              try {
                if (!resp) { entry.done = true; return; }
                entry.status = resp.status || 0;
                entry.updatedAt = Date.now();
                const ct = (resp.headers && resp.headers.get ? (resp.headers.get('content-type') || '') : '').toLowerCase();
                entry.contentType = ct;
                if (entry.status >= 400 && resp.clone) {
                  resp.clone().text().then((t) => { entry.errorSnippet = (t || '').replace(/\s+/g, ' ').trim().slice(0, 220); entry.done = true; }).catch(() => { entry.done = true; });
                  return;
                }
                entry.isStream = ct.includes('event-stream') || ct.includes('ndjson') || ct.includes('stream');
                entry.done = !entry.isStream;
              } catch (_) { entry.done = true; }
            }).catch((err) => { entry.done = true; entry.errorSnippet = String(err || '').slice(0, 200); });
          } catch (_) {}
          return p;
        };
      }
    } catch (_) {}
  })();
  """#

  static let runtimeInitJs: String = #"""
  (() => {
    try {
      if (location.protocol !== 'https:') return;
      if (window !== window.top) return;
      if (window.__museRuntimeInstalled) return;
      window.__museRuntimeInstalled = true;

      const initHost = (location.hostname || '').toLowerCase();
      const isMuseHost = initHost === 'muse.ai' || initHost.endsWith('.muse.ai');
      const origFetch = window.fetch;
      const authCheck = window.__museAuthCheck || { status: 'unknown', reason: '', checkedAt: 0, inflight: false };
      window.__museAuthCheck = authCheck;

      const markAuthInvalid = (reason) => {
        authCheck.status = 'invalid'; authCheck.reason = String(reason || 'unauthorized'); authCheck.checkedAt = Date.now();
        window.__museQuota = null; window.__museQuotaDetail = null;
        try { localStorage.removeItem('__muse_cached_quota__'); localStorage.removeItem('__muse_cached_quota_detail_v2__'); } catch (_) {}
      };
      const markAuthOk = () => { authCheck.status = 'ok'; authCheck.reason = ''; authCheck.checkedAt = Date.now(); };

      const BAD_EMAIL_RE = /^(?:support|privacy|help|legal|press|noreply|no-reply|info|security|contact|abuse|feedback|sales|terms|hello|team|admin|postmaster|notifications)@/i;
      const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      const PROVIDER_EMAIL_RE = /@(?:[a-z0-9-]+\.)?(?:muse\.ai|meta\.com|facebook\.com)$/i;
      const isGoodEmail = (s) => typeof s === 'string' && EMAIL_RE.test(s.trim().toLowerCase()) && !BAD_EMAIL_RE.test(s.trim().toLowerCase()) && !s.toLowerCase().endsWith('@example.com');
      const recordApiEmail = (raw) => {
        if (!isGoodEmail(raw)) return;
        const clean = raw.trim().toLowerCase();
        if (!window.__museApiEmail || (PROVIDER_EMAIL_RE.test(window.__museApiEmail) && !PROVIDER_EMAIL_RE.test(clean))) window.__museApiEmail = clean;
      };
      const recordApiName = (raw) => {
        if (typeof raw !== 'string') return;
        const clean = raw.replace(/\s+/g, ' ').trim();
        if (clean.length < 2 || clean.length > 60 || /^https?:\/\//i.test(clean)) return;
        if (!window.__museApiName) window.__museApiName = clean;
      };

      const setQuota = (text, pct) => {
        if (!text) return;
        const cleanPct = typeof pct === 'number' && Number.isFinite(pct) ? Math.max(0, Math.min(100, Math.round(pct))) : null;
        const obj = { text: String(text).slice(0, 48), pct: cleanPct };
        window.__museQuota = obj;
        try { localStorage.setItem('__muse_cached_quota__', JSON.stringify(obj)); } catch (_) {}
      };
      const saveDetail = (detail) => {
        if (!detail || !detail.planLabel) return;
        window.__museQuotaDetail = detail;
        try { localStorage.setItem('__muse_cached_quota_detail_v2__', JSON.stringify(detail)); } catch (_) {}
        const rem = typeof detail.planUsedPercent === 'number' ? Math.max(0, Math.min(100, 100 - detail.planUsedPercent)) : null;
        setQuota(detail.planValue || detail.planLabel, rem);
      };
      const mapMuseSub = (node) => {
        if (!node || typeof node !== 'object') return null;
        const s = (node.subscription && typeof node.subscription === 'object' && node.subscription.usage) ? node.subscription : node;
        const u = s.usage;
        if (!u || typeof u !== 'object') return null;
        if (!('state' in u) && !('percentUsed' in u) && !('percent_used' in u) && !('quotaStatus' in u) && !('quota_status' in u)) return null;
        const subType = s.subscriptionType || s.subscription_type || '';
        const tierName = (s.tier && typeof s.tier.name === 'string' && s.tier.name.trim()) || '';
        const planLabel = (typeof s.usageRowLabel === 'string' && s.usageRowLabel.trim()) || (typeof s.usage_row_label === 'string' && s.usage_row_label.trim()) || tierName || (subType === 'PAID' ? '订阅版' : subType === 'FREE' ? '免费版' : '基础额度');
        const rawPct = typeof u.percentUsed === 'number' ? u.percentUsed : u.percent_used;
        const qStatus = u.quotaStatus || u.quota_status || '';
        let planUsedPercent = null;
        if (u.state !== 'UNLIMITED' && typeof rawPct === 'number' && Number.isFinite(rawPct)) planUsedPercent = Math.max(0, Math.min(100, Math.round(rawPct)));
        else if (qStatus === 'DEPLETED') planUsedPercent = 100;
        const rawVal = (typeof s.usageRowValueLabel === 'string' && s.usageRowValueLabel.trim()) || (typeof s.usage_row_value_label === 'string' && s.usage_row_value_label.trim()) || '';
        const planValue = rawVal || (u.state === 'UNLIMITED' ? '无限额度' : planUsedPercent !== null ? ('已使用 ' + planUsedPercent + '%') : qStatus === 'DEPLETED' ? '已用尽' : qStatus === 'LOW' ? '额度偏低' : '额度充足');
        let planSubtext = (typeof s.statusSubtitle === 'string' && s.statusSubtitle.trim()) || (typeof s.usageRowFooter === 'string' && s.usageRowFooter.trim()) || null;
        if (!planSubtext) {
          const rawReset = u.resetsAt ?? u.resets_at;
          if (typeof rawReset === 'number' && rawReset > 1000000000) {
            const d = new Date(rawReset > 100000000000 ? rawReset : rawReset * 1000);
            if (!Number.isNaN(d.getTime())) planSubtext = '将在 ' + (d.getMonth() + 1) + '月' + d.getDate() + '日重置';
          }
        }
        const topupVal = (typeof s.topupRowValueLabel === 'string' && s.topupRowValueLabel.trim()) || '';
        const topupBal = typeof s.topupBalance === 'number' ? s.topupBalance : s.topup_balance;
        const topupTot = typeof s.topupTotal === 'number' ? s.topupTotal : s.topup_total;
        let extraLabel = null, extraValue = null, extraSubtext = null, extraUsedPercent = null;
        if (topupVal || (typeof topupTot === 'number' && topupTot > 0)) {
          extraLabel = (typeof s.topupRowLabel === 'string' && s.topupRowLabel.trim()) || '额外的使用额度';
          if (typeof topupTot === 'number' && topupTot > 0 && typeof topupBal === 'number') extraUsedPercent = Math.max(0, Math.min(100, Math.round(((topupTot - topupBal) / topupTot) * 100)));
          extraValue = topupVal || (extraUsedPercent !== null ? ('已使用 ' + extraUsedPercent + '%') : null);
          extraSubtext = '从不过期';
        }
        return { planLabel, planValue, planSubtext, planUsedPercent, extraLabel, extraValue, extraSubtext, extraUsedPercent };
      };

      const SKIP_INSPECT_KEYS = new Set(['messages', 'message', 'conversation', 'conversations', 'turns', 'history', 'content', 'contents', 'prompt', 'prompts', 'choices', 'parts', 'examples', 'samples', 'suggestions', 'tool_calls', 'toolCalls', 'delta', 'deltas']);
      const inspectNode = (node, depth, skipSub) => {
        if (!node || typeof node !== 'object' || depth > 8) return;
        if (Array.isArray(node)) { for (let i = 0; i < node.length && i < 20; i++) inspectNode(node[i], depth + 1, skipSub); return; }
        const looksLikeUserObj = ('user_id' in node || 'userId' in node || 'account_id' in node || 'accountId' in node || 'subscription' in node || 'is_authenticated' in node || 'authenticated' in node);
        for (const ek of ['user_email', 'userEmail', 'contact_email', 'primary_email', 'account_email', 'verified_email']) {
          if (typeof node[ek] === 'string' && node[ek].includes('@')) recordApiEmail(node[ek]);
        }
        if (looksLikeUserObj && typeof node.email === 'string' && node.email.includes('@')) {
          recordApiEmail(node.email);
        }
        if (looksLikeUserObj) {
          for (const nk of ['display_name', 'displayName', 'full_name', 'fullName', 'username']) {
            if (typeof node[nk] === 'string') recordApiName(node[nk]);
          }
        }
        if (looksLikeUserObj && typeof node.avatar_url === 'string' && node.avatar_url.startsWith('http')) window.__museApiAvatar = node.avatar_url;
        let nextSkip = Boolean(skipSub);
        if (!nextSkip) { const mapped = mapMuseSub(node); if (mapped) { saveDetail(mapped); nextSkip = true; } }
        const keys = Object.keys(node);
        for (let i = 0; i < keys.length && i < 35; i++) {
          const k = keys[i];
          if (SKIP_INSPECT_KEYS.has(k)) continue;
          const v = node[k];
          if (v && typeof v === 'object') inspectNode(v, depth + 1, nextSkip);
        }
      };
      const inspectText = (txt) => {
        if (typeof txt !== 'string' || txt.length < 2 || txt.length > 500000) return;
        if (!/percent_used|percentUsed|quota_status|quotaStatus|usageRowValueLabel|topupBalance|UNLIMITED|email|subscription/i.test(txt)) return;
        try { inspectNode(JSON.parse(txt), 0, false); return; } catch (_) {}
        const lines = txt.split('\n');
        for (let i = 0; i < lines.length && i < 250; i++) {
          const idx = lines[i].indexOf(':');
          if (idx > 0 && idx < 16) {
            const rest = lines[i].slice(idx + 1).trim();
            if (rest.startsWith('{') || rest.startsWith('[')) { try { inspectNode(JSON.parse(rest), 0, false); } catch (_) {} }
          }
        }
      };

      const scanTpChunk = (chunk) => {
        if (!Array.isArray(chunk)) return;
        for (let i = 0; i < chunk.length; i++) {
          const item = chunk[i];
          if (Array.isArray(item)) { scanTpChunk(item); continue; }
          if (typeof item === 'function') {
            let src = ''; try { src = Function.prototype.toString.call(item); } catch (_) { continue; }
            if (src.includes('fetchSubscriptionAction')) {
              const mAct = src.match(/createServerReference\)\("([0-9a-f]{32,64})"[^)]*"fetchSubscriptionAction"\)/);
              if (mAct) window.__museSubActionId = mAct[1];
              if (i > 0 && typeof chunk[i - 1] === 'number') window.__museSubModId = chunk[i - 1];
            }
            if (src.includes('preloadHatchSettingsData')) {
              const mPre = src.match(/\.A\((\d+)\)\.then\(\(\{preloadHatchSettingsData\b/);
              if (mPre) window.__musePreloadModId = parseInt(mPre[1], 10);
            }
          }
        }
      };

      if (isMuseHost) {
        try {
          const tpArr = Array.isArray(globalThis.TURBOPACK) ? globalThis.TURBOPACK : [];
          tpArr.forEach(scanTpChunk);
        } catch (_) {}

        window.__museVerifySession = async (force) => {
          if (authCheck.inflight) return;
          if (!force && authCheck.checkedAt && Date.now() - authCheck.checkedAt < 12000) return;
          const fetchFn = typeof origFetch === 'function' ? origFetch : window.fetch;
          authCheck.inflight = true;
          try {
            const r1 = await fetchFn.call(window, '/api/client-version', { credentials: 'same-origin', cache: 'no-store' });
            if (r1 && r1.status === 401) { markAuthInvalid('client_version_401'); return; }
            if (r1 && r1.ok) {
              const r2 = await fetchFn.call(window, '/api/auth/check', { method: 'POST', credentials: 'include', cache: 'no-store' });
              if (r2 && (r2.status === 401 || r2.status === 403)) { markAuthInvalid('auth_check_' + r2.status); return; }
              if (r2 && r2.ok) { try { r2.clone().text().then(inspectText).catch(() => {}); } catch (_) {} markAuthOk(); return; }
            }
            authCheck.checkedAt = Date.now();
          } catch (_) { authCheck.checkedAt = Date.now(); }
          finally { authCheck.inflight = false; }
        };

        window.__museRefreshBackendQuota = async (force) => {
          if (window.__museQuotaInflight) return;
          if (!force && window.__museQuotaFetchedAt && Date.now() - window.__museQuotaFetchedAt < 90000) return;
          const tpGlobal = globalThis.TURBOPACK;
          if (!tpGlobal || Array.isArray(tpGlobal) || typeof tpGlobal.push !== 'function') return;
          window.__museQuotaInflight = true;
          try {
            if (!window.__museTp) {
              tpGlobal.push(['__muse_init__', 999999991, (ctx) => { window.__museTp = ctx; }]);
              tpGlobal.push(['__muse_run__', { otherChunks: [], runtimeModuleIds: [999999991] }]);
            }
            const tp = window.__museTp;
            if (!tp) return;
            if (!window.__museSubModId && !window.__musePreloadModId && !window.__museScriptsScanned) {
              window.__museScriptsScanned = true;
              for (const sc of Array.from(document.querySelectorAll('script[src*="/_next/static/"]'))) {
                if (!sc.src) continue;
                try {
                  const txt = await origFetch.call(window, sc.src, { cache: 'force-cache' }).then((r) => r.text());
                  const mPre = txt.match(/\.A\((\d+)\)\.then\(\(\{preloadHatchSettingsData\b/);
                  if (mPre) window.__musePreloadModId = parseInt(mPre[1], 10);
                  const mAct = txt.match(/createServerReference\)\("([0-9a-f]{32,64})"[^)]*"fetchSubscriptionAction"\)/);
                  if (mAct) window.__museSubActionId = mAct[1];
                  if (window.__musePreloadModId && window.__museSubActionId) break;
                } catch (_) {}
              }
            }
            if (!window.__museSubModId && window.__musePreloadModId && typeof tp.A === 'function') await tp.A(window.__musePreloadModId).catch(() => {});
            if (window.__museSubModId && typeof tp.i === 'function') {
              const mod = tp.i(window.__museSubModId);
              const fn = mod && (mod.f || mod.default || Object.values(mod).find((x) => typeof x === 'function'));
              if (typeof fn === 'function') {
                const res = await fn({ includeAgreement: true });
                inspectNode(res, 0, true);
                const mapped = mapMuseSub(res);
                if (mapped) { markAuthOk(); window.__museQuotaFetchedAt = Date.now(); saveDetail(mapped); return; }
              }
            }
            let callServerFn = null;
            if (tp.c && typeof tp.c.values === 'function') {
              for (const m of tp.c.values()) { if (m && m.exports && typeof m.exports.callServer === 'function') { callServerFn = m.exports.callServer; break; } }
            }
            const aid = window.__museSubActionId || '40e0249eeae158685b6a8d0c3b203f53dd4f2c7d63';
            if (callServerFn && aid) {
              const res = await callServerFn(aid, [{ includeAgreement: true }]);
              inspectNode(res, 0, true);
              const mapped = mapMuseSub(res);
              if (mapped) { markAuthOk(); window.__museQuotaFetchedAt = Date.now(); saveDetail(mapped); }
            }
          } catch (_) {}
          finally { window.__museQuotaInflight = false; }
        };

        if (typeof origFetch === 'function') {
          const prevFetch = window.fetch;
          window.fetch = function(...args) {
            const p = prevFetch.apply(this, args);
            p.then((res) => {
              try {
                const ct = (res.headers && res.headers.get('content-type')) || '';
                if (!ct.includes('event-stream') && (ct.includes('json') || ct.includes('text'))) {
                  res.clone().text().then(inspectText).catch(() => {});
                }
              } catch (_) {}
            }).catch(() => {});
            return p;
          };
        }

        // Auto-approve watcher
        const BASE_DANGER_RE = /删除|移除|注销|清空|退出登录|退出账户|支付|付款|购买|订阅|充值|转账|密码|更改邮箱|停用|delete|remove|logout|sign out|payment|purchase|billing|subscribe|charge|transfer|password/i;
        const PROMPT_RE = /授权|审批|权限|批准|请求允许|请求执行|需要你的允许|需要确认|是否(?:允许|批准|授权|同意)|approve|approval|authorize|permission|wants to|needs approval|allow\s+.{0,32}\bto\b/i;
        const SINGLE_APPROVE_BTN_RE = /^(?:允许(?!.*(?:始终|总是))[^，。！？]{0,10}|本次允许|仅允许一次|批准(?!.*(?:始终|总是))[^，。！？]{0,10}|同意|确认授权|allow(?!\s+always)(?:\s+(?:once|this\s+time))?|approve(?:\s+once)?|authorize|grant)$/i;
        const APPROVE_BTN_RE = /^(?:(?:允许|本次允许|仅允许一次|始终允许|批准)[^，。！？]{0,16}|同意|确认授权|(?:allow|always\s+allow|approve|authorize|grant)(?:\s+[\w\s'-]{1,24})?)$/i;
        const REJECT_BTN_RE = /^(?:(?:拒绝|不允许|不批准)[^，。！？]{0,12}|取消|暂不|(?:deny|decline|reject|don't allow)|cancel|never)$/i;
        const clickedAt = new WeakMap();
        const getLbl = (b) => ((b.innerText || b.textContent || b.getAttribute('aria-label') || '') + '').replace(/\s+/g, ' ').trim();
        const isDanger = (txt) => {
          if (BASE_DANGER_RE.test(txt)) return true;
          const extra = window.__museAutoApproveExtraDanger || '';
          return extra ? extra.split(/[,，\n]+/).map((w) => w.trim()).filter(Boolean).some((w) => txt.toLowerCase().includes(w.toLowerCase())) : false;
        };
        const findApprovalTarget = () => {
          try {
            for (const b of document.querySelectorAll('button, [role="button"]')) {
              const r = b.getBoundingClientRect();
              if (r.width < 16 || r.height < 14 || b.disabled || (b.closest && b.closest('nav, aside'))) continue;
              const lbl = getLbl(b);
              if (!APPROVE_BTN_RE.test(lbl) || REJECT_BTN_RE.test(lbl) || isDanger(lbl)) continue;
              let cur = b.parentElement;
              for (let s = 0; s < 7 && cur && cur !== document.body; s++) {
                const txt = (cur.innerText || '').trim();
                if (txt.length > 2200 || isDanger(txt)) break;
                if (txt.length >= 6 && PROMPT_RE.test(txt)) {
                  const btns = Array.from(cur.querySelectorAll('button, [role="button"]')).filter((x) => !x.disabled);
                  const hasReject = btns.some((x) => REJECT_BTN_RE.test(getLbl(x)));
                  if (hasReject || cur.getAttribute('role') === 'dialog' || cur.getAttribute('aria-modal') === 'true') {
                    const okBtns = btns.filter((x) => { const xl = getLbl(x); return APPROVE_BTN_RE.test(xl) && !REJECT_BTN_RE.test(xl) && !isDanger(xl); });
                    if (okBtns.length > 0) return { button: okBtns.find((x) => SINGLE_APPROVE_BTN_RE.test(getLbl(x))) || okBtns[0], text: txt };
                  }
                }
                cur = cur.parentElement;
              }
            }
          } catch (_) {}
          return null;
        };
        window.__museFindAuthPrompt = () => { const t = findApprovalTarget(); return t ? t.text.slice(0, 140) : ''; };
        window.__museScanAutoApprove = () => {
          if (window.__museAutoApprove !== true) return false;
          const target = findApprovalTarget();
          if (!target) return false;
          const now = Date.now();
          if (now - (clickedAt.get(target.button) || 0) < (window.__museAutoApproveCooldownMs || 4000)) return false;
          clickedAt.set(target.button, now);
          target.button.click();
          return true;
        };
        setInterval(() => { if (window.__museAutoApprove === true) window.__museScanAutoApprove(); }, 1200);

        // /slash Quick-Skill Palette
        const ensurePalette = () => {
          let box = document.getElementById('__muse_slash_palette__');
          if (box) return box;
          box = document.createElement('div');
          box.id = '__muse_slash_palette__';
          Object.assign(box.style, {
            position: 'fixed', zIndex: '2147483640', minWidth: '280px', maxWidth: '420px', maxHeight: '260px',
            overflowY: 'auto', background: '#141724', color: '#f1f5f9', border: '1px solid rgba(148,163,184,0.28)',
            borderRadius: '12px', boxShadow: '0 14px 36px rgba(0,0,0,0.42)', padding: '6px',
            fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif', fontSize: '12.5px', display: 'none'
          });
          document.body.appendChild(box);
          return box;
        };
        const setVal = (el, text) => {
          el.focus();
          if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
            const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
            const desc = Object.getOwnPropertyDescriptor(proto, 'value');
            if (desc && desc.set) desc.set.call(el, text); else el.value = text;
            el.dispatchEvent(new Event('input', { bubbles: true }));
          } else {
            el.textContent = text; el.dispatchEvent(new Event('input', { bubbles: true }));
          }
        };
        document.addEventListener('input', (ev) => {
          try {
            if (!window.__museSlashEnabled || !Array.isArray(window.__museSlashItems) || !window.__museSlashItems.length) return;
            const el = ev.target;
            if (!el || (el.tagName !== 'TEXTAREA' && el.getAttribute?.('contenteditable') !== 'true')) return;
            const val = (el.tagName === 'TEXTAREA' ? el.value : (el.innerText || '')).trimStart();
            const m = val.match(/^\/([a-zA-Z0-9\u4e00-\u9fa5_-]{0,24})(?:\s+([\s\S]*))?$/);
            const box = ensurePalette();
            if (!m) { box.style.display = 'none'; return; }
            const q = (m[1] || '').toLowerCase(), rest = (m[2] || '').trim();
            const hits = window.__museSlashItems.filter((it) => !q || it.command.toLowerCase().includes(q) || it.title.toLowerCase().includes(q)).slice(0, 8);
            if (!hits.length) { box.style.display = 'none'; return; }
            const rect = el.getBoundingClientRect();
            box.style.left = Math.max(12, Math.min(window.innerWidth - 340, rect.left)) + 'px';
            box.style.bottom = Math.max(16, window.innerHeight - rect.top + 8) + 'px';
            box.innerHTML = '';
            for (const item of hits) {
              const row = document.createElement('div');
              Object.assign(row.style, { padding: '7px 10px', borderRadius: '8px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '2px' });
              row.onmouseenter = () => { row.style.background = 'rgba(99,102,241,0.28)'; };
              row.onmouseleave = () => { row.style.background = 'transparent'; };
              const head = document.createElement('div'); head.style.fontWeight = '600'; head.textContent = '/' + item.command + ' · ' + item.title;
              const desc = document.createElement('div'); desc.style.fontSize = '11px'; desc.style.opacity = '0.72'; desc.textContent = item.description || item.template.slice(0, 60);
              row.append(head, desc);
              row.onmousedown = (e) => {
                e.preventDefault();
                const expanded = item.template.includes('{{input}}') ? item.template.replace(/\{\{\s*input\s*\}\}/gi, rest) : (rest ? item.template + '\n\n' + rest : item.template);
                setVal(el, expanded);
                box.style.display = 'none';
              };
              box.appendChild(row);
            }
            box.style.display = 'block';
          } catch (_) {}
        }, true);
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { const b = document.getElementById('__muse_slash_palette__'); if (b) b.style.display = 'none'; } }, true);
      }
    } catch (_) {}
  })();
  """#

  static let identityProbeJs: String = #"""
  (() => {
    try {
      const host = (location.hostname || '').toLowerCase();
      const path = (location.pathname || '').toLowerCase();
      const isMuse = host === 'muse.ai' || host.endsWith('.muse.ai');
      const isMetaCenter = host === 'accountscenter.meta.com';
      const mk = (p) => JSON.stringify(Object.assign({ auth: false, loggedOut: false, pageError: '', email: '', displayName: '', avatar: '', quotaText: '', quotaPct: null, quotaDetail: null }, p));
      if (document.readyState === 'loading') return mk({});
      const bad = /^(support|privacy|help|legal|press|noreply|no-reply|info|security|contact|abuse|feedback|sales|terms|hello|team|admin)@/i;
      const prov = /@(?:[a-z0-9-]+\.)?(?:muse\.ai|meta\.com|facebook\.com)$/i;
      const emailRe = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
      const cands = [];
      const push = (raw) => { if (typeof raw === 'string' && raw.includes('@')) { const m = raw.match(emailRe); if (m) cands.push(...m); } };
      const bodyText = (document.body && document.body.innerText) || '';
      if (isMetaCenter) {
        push(bodyText);
        const valid = [...new Set(cands.map((c) => c.toLowerCase()))].filter((c) => !bad.test(c) && !c.endsWith('@example.com'));
        return mk({ email: valid.find((e) => !prov.test(e)) || valid[0] || '', emailAuthoritative: true });
      }
      if (!isMuse) return mk({});
      const hasComposer = Array.from(document.querySelectorAll('textarea, [contenteditable="true"]')).some((el) => !el.disabled && el.getBoundingClientRect().width > 120);
      if (/^\/(login|signin|signup|auth)\b/.test(path)) return mk({ loggedOut: true });
      if (!hasComposer && !/^\/(settings|profile|account)\b/.test(path) && /登录或创建账户|登录\s*Muse|Log in to Muse|Log in or sign up|Continue with email|输入验证码|verification code/i.test(bodyText)) return mk({ loggedOut: true });
      if (/^\/blocked\b/.test(path)) return mk({ pageError: '账号需安全验证或受限，请在右侧页面处理' });
      if (typeof window.__museRefreshBackendQuota === 'function') window.__museRefreshBackendQuota(false);
      if (typeof window.__museVerifySession === 'function') window.__museVerifySession(false);
      if (!hasComposer && window.__museAuthCheck && window.__museAuthCheck.status === 'invalid') return mk({ loggedOut: true });
      if (!hasComposer && !/^\/(settings|profile|account)\b/.test(path) && (!window.__museAuthCheck || window.__museAuthCheck.status !== 'ok')) return mk({});
      if (window.__museApiEmail) cands.push(window.__museApiEmail);
      // Only inspect visible text on explicit account/settings pages — never scrape chat body or sample landing cards
      if (/^\/(settings|profile|account)\b/.test(path)) {
        push(bodyText);
      }
      const valid = [...new Set(cands.map((c) => c.toLowerCase()))].filter((c) => !bad.test(c) && !c.endsWith('@example.com') && !c.endsWith('@sentry.io'));
      const foundEmail = valid.find((e) => !prov.test(e)) || valid[0] || '';
      const extractLiveAvatar = () => {
        const selectors = [
          '[data-hatch-media-owner="avatar-layer"]',
          '[data-hatch-avatar-host]:not([data-hatch-avatar-host-hidden="true"]) video',
          '[data-hatch-avatar-host]:not([data-hatch-avatar-host-hidden="true"]) img',
          '[data-hatch-avatar-host] video',
          '[data-hatch-avatar-host] img',
          '[data-hatch-avatar-media-static] video',
          '[data-hatch-avatar-media-static] img',
          '[class*="hatch-avatar"] video',
          '[class*="hatch-avatar"] img',
          '[data-avatar-parity-side] img',
          '[data-testid*="avatar" i] img',
          'header [class*="avatar" i] img',
          'nav [class*="avatar" i] img',
          'button[aria-label*="Profile" i] img',
          'button[aria-label*="Account" i] img',
          'img[src^="blob:"]',
          '[class*="avatar" i] img'
        ];
        let target = null;
        for (const sel of selectors) {
          const isHatch = sel.includes('hatch');
          const list = document.querySelectorAll(sel);
          for (const el of list) {
            if (el.closest && el.closest('.landing-rebus-avatar-slot')) continue;
            const r = el.getBoundingClientRect();
            if (!isHatch && (r.width < 16 || r.height < 16 || r.width > 520 || Math.abs(r.width - r.height) > 64)) continue;
            if (isHatch && r.width > 520) continue;
            if (el.tagName === 'VIDEO' && el.readyState >= 2 && el.videoWidth > 0) { target = el; break; }
            if (el.tagName === 'IMG' && el.complete && el.naturalWidth > 0) { target = el; break; }
          }
          if (target) break;
        }
        if (!target) return window.__museApiAvatar || window.__museAvatarData || '';
        const isVideo = target.tagName === 'VIDEO';
        const srcKey = (target.currentSrc || target.src || target.poster || '') + (isVideo ? ('@' + Math.floor((target.currentTime || 0) * 2)) : '');
        if (!isVideo && srcKey && window.__museAvatarKey === srcKey && window.__museAvatarData) {
          return window.__museAvatarData;
        }
        try {
          const sw = isVideo ? target.videoWidth : target.naturalWidth;
          const sh = isVideo ? target.videoHeight : target.naturalHeight;
          if (!sw || !sh) return window.__museApiAvatar || window.__museAvatarData || '';
          const size = 72;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) return window.__museApiAvatar || window.__museAvatarData || '';
          const side = Math.min(sw, sh);
          const sx = (sw - side) / 2;
          const sy = (sh - side) / 2;
          ctx.drawImage(target, sx, sy, side, side, 0, 0, size, size);
          const px = ctx.getImageData(0, 0, size, size).data;
          let visible = 0;
          for (let i = 3; i < px.length; i += 64) { if (px[i] > 12) { visible++; if (visible >= 4) break; } }
          if (visible < 4) return window.__museApiAvatar || window.__museAvatarData || '';
          let dataUrl = canvas.toDataURL('image/webp', 0.85);
          if (!dataUrl || !dataUrl.startsWith('data:image/') || dataUrl.length < 32) {
            dataUrl = canvas.toDataURL('image/png');
          }
          if (dataUrl && dataUrl.startsWith('data:image/') && dataUrl.length < 60000) {
            window.__museAvatarKey = srcKey;
            window.__museAvatarData = dataUrl;
            return dataUrl;
          }
        } catch (_) {}
        if (!isVideo && target.src && target.src.startsWith('http')) return target.src;
        return window.__museApiAvatar || window.__museAvatarData || '';
      };
      const avatar = extractLiveAvatar();
      let detail = window.__museQuotaDetail || null;
      if (!detail) { try { const c = localStorage.getItem('__muse_cached_quota_detail_v2__'); if (c) detail = JSON.parse(c); } catch (_) {} }
      const quotaText = detail ? (detail.planValue || detail.planLabel) : ((window.__museQuota && window.__museQuota.text) || '');
      const quotaPct = detail && typeof detail.planUsedPercent === 'number' ? Math.max(0, Math.min(100, 100 - detail.planUsedPercent)) : (window.__museQuota ? window.__museQuota.pct : null);
      return mk({ auth: true, email: foundEmail, displayName: window.__museApiName || '', avatar, quotaText, quotaPct, quotaDetail: detail });
    } catch (_) {
      return JSON.stringify({ auth: false, loggedOut: false, pageError: '', email: '', displayName: '', avatar: '', quotaText: '', quotaPct: null, quotaDetail: null });
    }
  })();
  """#

  static func buildGroupSendJs(adapter: SiteAdapterConfig, jobId: String, promptText: String) -> String {
    let aJson = jsonString(adapter)
    let jJson = jsonString(jobId)
    let pJson = jsonString(promptText)
    return """
    (() => {
      try {
        const adapter = \(aJson);
        const jobId = \(jJson);
        const promptText = \(pJson);
        const isVis = (el, w = 16, h = 12) => { if (!el || !el.isConnected) return false; const r = el.getBoundingClientRect(); return r.width >= w && r.height >= h; };
        if (window.__museAutoApprove === true && typeof window.__museScanAutoApprove === 'function' && window.__museScanAutoApprove()) return JSON.stringify({ ok: false, status: 'retry_soon', error: '' });
        if (typeof window.__museFindAuthPrompt === 'function' && window.__museFindAuthPrompt()) return JSON.stringify({ ok: false, status: 'needs_auth', error: '检测到页面授权确认，请前往该账号页面点击允许' });
        const usable = (el) => el && !el.disabled && !el.readOnly && isVis(el, 80, 16);
        let composer = null;
        for (const sel of (adapter.composerSelectors || [])) {
          try { const m = Array.from(document.querySelectorAll(sel)).filter(usable); if (m.length) { composer = m.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0]; break; } } catch (_) {}
        }
        if (!composer) composer = Array.from(document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]')).filter(usable).sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0] || null;
        if (!composer) return JSON.stringify({ ok: false, status: 'no_composer', error: '当前页面未找到聊天输入框，请切换至该账号页检查登录状态' });
        const mainEl = document.querySelector('main, [role="main"]') || document.body;
        const baselineText = (mainEl && mainEl.innerText ? mainEl.innerText : '').trim();
        const lines = promptText.split('\\n').map((l) => l.trim()).filter(Boolean);
        const isFooter = (l) => l.includes('不要复述上方方括号标题');
        const promptNeedle = (lines.length >= 2 && isFooter(lines[lines.length - 1])) ? lines[lines.length - 2] : (lines[lines.length - 1] || promptText.trim());
        window.__museGroupJobs = window.__museGroupJobs || {};
        window.__museGroupJobs[jobId] = {
          jobId, promptText, promptNeedle, baselineText,
          baselineNeedleCount: promptNeedle ? (baselineText.split(promptNeedle).length - 1) : 0,
          baselineMarkerCount: baselineText.split('（请直接回答「当前问题」，不要复述上方方括号标题）').length - 1,
          netStartSeq: (window.__museNet && window.__museNet.seq) || 0,
          startedAt: Date.now(), lastText: '', lastChangedAt: Date.now(), lastDomMutAt: Date.now()
        };
        try {
          const obs = new MutationObserver(() => { if (window.__museGroupJobs?.[jobId]) window.__museGroupJobs[jobId].lastDomMutAt = Date.now(); });
          obs.observe(mainEl, { childList: true, subtree: true, characterData: true });
          window.__museGroupJobs[jobId].observer = obs;
        } catch (_) {}
        composer.focus();
        if (composer.tagName === 'TEXTAREA' || composer.tagName === 'INPUT') {
          const proto = composer.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          const desc = Object.getOwnPropertyDescriptor(proto, 'value');
          if (desc && desc.set) desc.set.call(composer, promptText); else composer.value = promptText;
          composer.dispatchEvent(new Event('input', { bubbles: true }));
          composer.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
          composer.textContent = promptText; composer.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const findSend = () => {
          const scopes = [composer.closest('form'), composer.parentElement?.parentElement, composer.parentElement, document].filter(Boolean);
          for (const sel of (adapter.sendButtonSelectors || [])) {
            for (const sc of scopes) {
              try { for (const b of sc.querySelectorAll(sel)) { if (isVis(b, 16, 16) && !b.disabled) return b; } } catch (_) {}
            }
          }
          return null;
        };
        const sendEnter = () => {
          composer.focus();
          ['keydown', 'keypress', 'keyup'].forEach((t) => composer.dispatchEvent(new KeyboardEvent(t, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true })));
        };
        setTimeout(() => { if (adapter.preferEnterSubmit) { sendEnter(); return; } const btn = findSend(); if (btn) btn.click(); else sendEnter(); }, 90);
        return JSON.stringify({ ok: true });
      } catch (err) {
        return JSON.stringify({ ok: false, status: 'error', error: String(err) });
      }
    })();
    """
  }

  static func buildGroupPollJs(adapter: SiteAdapterConfig, jobId: String) -> String {
    let aJson = jsonString(adapter)
    let jJson = jsonString(jobId)
    return """
    (() => {
      try {
        const adapter = \(aJson);
        const jobId = \(jJson);
        const job = window.__museGroupJobs && window.__museGroupJobs[jobId];
        if (!job) return JSON.stringify({ state: 'error', text: '', error: '页面已刷新或任务上下文已丢失' });
        if (window.__museAutoApprove === true && typeof window.__museScanAutoApprove === 'function' && window.__museScanAutoApprove()) return JSON.stringify({ state: 'streaming', text: job.lastText || '' });
        if (typeof window.__museFindAuthPrompt === 'function' && window.__museFindAuthPrompt()) return JSON.stringify({ state: 'needs_auth', text: job.lastText || '', error: '触发页面授权确认，请前往该账号页点击允许' });
        let domGen = false;
        for (const sel of (adapter.stopButtonSelectors || [])) {
          try { if (Array.from(document.querySelectorAll(sel)).some((el) => !el.disabled && el.getBoundingClientRect().width > 12)) { domGen = true; break; } } catch (_) {}
        }
        const mainEl = document.querySelector('main, [role="main"]') || document.body;
        const fullText = (mainEl && mainEl.innerText ? mainEl.innerText : '').trim();
        const endMarker = '（请直接回答「当前问题」，不要复述上方方括号标题）';
        let cand = '';
        if (fullText.split(endMarker).length - 1 > (job.baselineMarkerCount || 0)) {
          const i = fullText.lastIndexOf(endMarker); if (i >= 0) cand = fullText.slice(i + endMarker.length).trim();
        } else if (job.promptNeedle && fullText.split(job.promptNeedle).length - 1 > (job.baselineNeedleCount || 0)) {
          const i = fullText.lastIndexOf(job.promptNeedle); if (i >= 0) cand = fullText.slice(i + job.promptNeedle.length).trim();
        } else if (fullText.length > job.baselineText.length + 12 && fullText.startsWith(job.baselineText.slice(0, 80))) {
          cand = fullText.slice(job.baselineText.length).trim();
        }
        const tw = Array.isArray(adapter.transientStatusWords) ? adapter.transientStatusWords : [];
        let cleaned = cand;
        for (let k = 0; k < 5; k++) {
          let next = cleaned.replace(/(?:\\r?\\n|\\s|^)(?:Muse|复制|Copy|重试|Retry|发送|停止|空闲中|已连接|\\d{1,2}:\\d{2})$/i, '').trim();
          for (const w of tw) if (w && next.endsWith(w)) next = next.slice(0, -w.length).trim();
          if (next === cleaned) break;
          cleaned = next;
        }
        if (tw.some((w) => cleaned === w)) { domGen = true; cleaned = ''; }
        const now = Date.now();
        if (cleaned && cleaned !== job.lastText && cleaned !== job.promptText.trim()) { job.lastText = cleaned; job.lastChangedAt = now; }
        const cleanup = () => { try { job.observer?.disconnect(); } catch (_) {} delete window.__museGroupJobs[jobId]; };
        const stable = now - job.lastChangedAt;
        const recentMut = now - (job.lastDomMutAt || job.startedAt) < 2500;
        if (job.lastText) {
          const need = adapter.asyncAgent ? 4500 : 1800;
          if ((!domGen && !recentMut && stable >= need) || stable >= 24000) { cleanup(); return JSON.stringify({ state: 'done', text: job.lastText }); }
          return JSON.stringify({ state: 'streaming', text: job.lastText });
        }
        if (now - job.startedAt >= 95000) { cleanup(); return JSON.stringify({ state: 'error', text: '', error: '等待 Muse 回复超时（95秒）' }); }
        return JSON.stringify({ state: 'streaming', text: '' });
      } catch (err) {
        return JSON.stringify({ state: 'error', text: '', error: String(err) });
      }
    })();
    """
  }

  static func buildInjectComposerJs(text: String, autoSubmit: Bool) -> String {
    let tJson = jsonString(text)
    return """
    (() => {
      try {
        const text = \(tJson);
        const autoSubmit = \(autoSubmit ? "true" : "false");
        const list = Array.from(document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]')).filter((el) => !el.disabled && el.getBoundingClientRect().width > 80);
        list.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
        const el = list[0];
        if (!el) return JSON.stringify({ ok: false, error: '当前页面未找到聊天输入框' });
        el.focus();
        if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
          const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          const desc = Object.getOwnPropertyDescriptor(proto, 'value');
          const prev = (el.value || '').trim();
          const next = prev ? (prev + '\\n\\n' + text) : text;
          if (desc && desc.set) desc.set.call(el, next); else el.value = next;
          el.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
          const prev = (el.innerText || '').trim();
          el.textContent = prev ? (prev + '\\n\\n' + text) : text;
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (autoSubmit) setTimeout(() => { const b = document.querySelector('button[aria-label*="发送"], button[aria-label*="Send" i], button[type="submit"]'); if (b && !b.disabled) b.click(); }, 120);
        return JSON.stringify({ ok: true });
      } catch (err) { return JSON.stringify({ ok: false, error: String(err) }); }
    })();
    """
  }

  static let exportConversationJs: String = #"""
  (() => {
    try {
      const title = document.title || 'Muse Conversation';
      const url = location.href;
      const root = document.querySelector('[data-testid="message-list"]') || document.querySelector('main, [role="main"]') || document.body;
      const nodes = Array.from(root.querySelectorAll('[data-message-author-role], [data-role], article, [data-testid="message-bubble"]'));
      const messages = [];
      for (const n of nodes) {
        const role = n.getAttribute('data-message-author-role') || n.getAttribute('data-role') || 'message';
        const txt = (n.innerText || '').trim();
        if (txt.length >= 2) messages.push({ role, content: txt });
      }
      if (!messages.length) {
        const fb = (root.innerText || '').trim();
        if (fb) messages.push({ role: 'page', content: fb });
      }
      return JSON.stringify({ ok: true, title, url, messages });
    } catch (err) {
      return JSON.stringify({ ok: false, error: String(err) });
    }
  })();
  """#
}
