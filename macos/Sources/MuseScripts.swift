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

  static let backgroundRafInitJs: String = #"""
  (() => {
    try {
      if (window.__museRafInstalled) return;
      window.__museRafInstalled = true;
      const origRaf = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : null;
      const origCancel = window.cancelAnimationFrame ? window.cancelAnimationFrame.bind(window) : null;
      if (!origRaf) return;
      let nextId = 1;
      const timers = new Map();
      const natives = new Map();
      window.requestAnimationFrame = (cb) => {
        if (typeof cb !== 'function') return 0;
        const id = nextId++;
        if (document.visibilityState !== 'hidden') {
          const nid = origRaf((ts) => { natives.delete(id); cb(ts); });
          natives.set(id, nid);
          return id;
        }
        const tid = setTimeout(() => { timers.delete(id); cb(performance.now()); }, 32);
        timers.set(id, tid);
        return id;
      };
      window.cancelAnimationFrame = (id) => {
        if (timers.has(id)) {
          clearTimeout(timers.get(id));
          timers.delete(id);
        } else if (natives.has(id)) {
          const nid = natives.get(id);
          natives.delete(id);
          if (origCancel) origCancel(nid);
        } else if (origCancel) {
          origCancel(id);
        }
      };
    } catch (_) {}
  })();
  """#

  /// Pauses idle WebSocket / EventSource long connections & noisy background heartbeats while a warm view
  /// is hidden in background, then wakes them cleanly when the user switches back (reducing same-IP concurrency).
  static let backgroundSuspendInitJs: String = #"""
  (() => {
    try {
      if (window.__museBgSuspendInstalled) return;
      window.__museBgSuspendInstalled = true;
      window.__museBgSuspended = false;

      const OrigWS = window.WebSocket;
      const OrigES = window.EventSource;
      const liveWS = new Set();
      const pausedWS = new Set();
      const liveES = new Set();
      const BG_NOISE_FETCH_RE = /google-analytics|googletagmanager|\/_mp\/|\/cdn-cgi\/rum|\/otlp\/|\/pixel\/|\/unread-count|\/consent\/status|\/client-ip|\/heartbeat|\/ping\b|\/telemetry/i;

      if (typeof OrigWS === 'function') {
        const WrappedWS = function(url, protocols) {
          if (window.__museBgSuspended) {
            // Defer opening a real socket while hidden; will trigger normal reconnect on wake
            const stub = {
              url: String(url || ''),
              protocol: '',
              extensions: '',
              bufferedAmount: 0,
              binaryType: 'blob',
              readyState: OrigWS.CONNECTING,
              onopen: null, onmessage: null, onerror: null, onclose: null,
              _listeners: {},
              addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); },
              removeEventListener(type, fn) { this._listeners[type] = (this._listeners[type] || []).filter((f) => f !== fn); },
              dispatchEvent(ev) {
                const h = this['on' + ev.type];
                if (typeof h === 'function') { try { h.call(this, ev); } catch (_) {} }
                for (const fn of (this._listeners[ev.type] || [])) { try { fn.call(this, ev); } catch (_) {} }
                return true;
              },
              send() {},
              close() { this.readyState = OrigWS.CLOSED; pausedWS.delete(this); }
            };
            pausedWS.add(stub);
            return stub;
          }

          const ws = protocols !== undefined ? new OrigWS(url, protocols) : new OrigWS(url);
          liveWS.add(ws);
          ws.__museSuppressedClose = false;
          const origAdd = ws.addEventListener.bind(ws);
          const origRemove = ws.removeEventListener.bind(ws);
          const closeHandlers = new Set();
          ws.addEventListener = function(type, listener, opts) {
            if (type === 'close' && typeof listener === 'function') {
              const wrapped = function(ev) {
                if (ws.__museSuppressedClose && window.__museBgSuspended) return;
                return listener.call(this, ev);
              };
              listener.__museWrap = wrapped;
              closeHandlers.add(listener);
              return origAdd(type, wrapped, opts);
            }
            return origAdd(type, listener, opts);
          };
          ws.removeEventListener = function(type, listener, opts) {
            if (type === 'close' && listener && listener.__museWrap) {
              closeHandlers.delete(listener);
              return origRemove(type, listener.__museWrap, opts);
            }
            return origRemove(type, listener, opts);
          };
          ws.__museNotifyWakeClose = () => {
            try {
              const ev = typeof CloseEvent === 'function'
                ? new CloseEvent('close', { code: 1006, reason: 'wake-reconnect', wasClean: false })
                : new Event('close');
              if (typeof ws.__museSavedOnClose === 'function') {
                try { ws.__museSavedOnClose.call(ws, ev); } catch (_) {}
              } else if (typeof ws.onclose === 'function') {
                try { ws.onclose.call(ws, ev); } catch (_) {}
              }
              for (const fn of Array.from(closeHandlers)) {
                try { fn.call(ws, ev); } catch (_) {}
              }
            } catch (_) {}
          };
          origAdd('close', () => { liveWS.delete(ws); });
          return ws;
        };
        WrappedWS.prototype = OrigWS.prototype;
        WrappedWS.CONNECTING = OrigWS.CONNECTING;
        WrappedWS.OPEN = OrigWS.OPEN;
        WrappedWS.CLOSING = OrigWS.CLOSING;
        WrappedWS.CLOSED = OrigWS.CLOSED;
        window.WebSocket = WrappedWS;
      }

      if (typeof OrigES === 'function') {
        const WrappedES = function(url, init) {
          const es = init !== undefined ? new OrigES(url, init) : new OrigES(url);
          liveES.add(es);
          const origClose = es.close.bind(es);
          es.close = function() { liveES.delete(es); return origClose(); };
          return es;
        };
        WrappedES.prototype = OrigES.prototype;
        WrappedES.CONNECTING = OrigES.CONNECTING;
        WrappedES.OPEN = OrigES.OPEN;
        WrappedES.CLOSED = OrigES.CLOSED;
        window.EventSource = WrappedES;
      }

      if (typeof window.fetch === 'function') {
        const prevFetch = window.fetch.bind(window);
        window.fetch = function(input, init) {
          try {
            if (window.__museBgSuspended) {
              const url = typeof input === 'string' ? input : (input && input.url ? String(input.url) : '');
              if (url && BG_NOISE_FETCH_RE.test(url)) {
                return Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
              }
            }
          } catch (_) {}
          return prevFetch(input, init);
        };
      }

      window.__museSetBgSuspended = (suspend) => {
        const next = Boolean(suspend);
        if (next === window.__museBgSuspended) return;
        window.__museBgSuspended = next;
        if (next) {
          for (const ws of Array.from(liveWS)) {
            try {
              if (ws.readyState === OrigWS.OPEN || ws.readyState === OrigWS.CONNECTING) {
                ws.__museSuppressedClose = true;
                if (typeof ws.onclose === 'function') {
                  ws.__museSavedOnClose = ws.onclose;
                  ws.onclose = null;
                }
                pausedWS.add(ws);
                ws.close(1000, 'bg-hibernate');
              }
            } catch (_) {}
          }
          for (const es of Array.from(liveES)) {
            try { es.close(); } catch (_) {}
          }
          liveES.clear();
        } else {
          const toWake = Array.from(pausedWS);
          pausedWS.clear();
          for (const ws of toWake) {
            try {
              ws.__museSuppressedClose = false;
              if (typeof ws.__museNotifyWakeClose === 'function') {
                ws.__museNotifyWakeClose();
              } else if (typeof ws.dispatchEvent === 'function') {
                ws.readyState = OrigWS.CLOSED;
                const ev = typeof CloseEvent === 'function'
                  ? new CloseEvent('close', { code: 1006, reason: 'wake-reconnect', wasClean: false })
                  : new Event('close');
                ws.dispatchEvent(ev);
              }
            } catch (_) {}
          }
          try { window.dispatchEvent(new Event('online')); } catch (_) {}
          try { document.dispatchEvent(new Event('visibilitychange')); } catch (_) {}
        }
      };
    } catch (_) {}
  })();
  """#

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
      const BAD_NAME_RE = /^(?:Meta|Muse|Button|Settings|Profile|Account|User|Avatar|Loading|Unknown|Hatch|Home|Chat|New Chat|Log in|Sign up|待登录账号|已登录账号|通用|设置)$/i;
      const isGoodEmail = (s) => typeof s === 'string' && EMAIL_RE.test(s.trim().toLowerCase()) && !BAD_EMAIL_RE.test(s.trim().toLowerCase()) && !s.toLowerCase().endsWith('@example.com') && !s.toLowerCase().endsWith('@sentry.io');
      const recordApiEmail = (raw) => {
        if (!isGoodEmail(raw)) return;
        const clean = raw.trim().toLowerCase();
        if (!window.__museApiEmail || (PROVIDER_EMAIL_RE.test(window.__museApiEmail) && !PROVIDER_EMAIL_RE.test(clean))) window.__museApiEmail = clean;
      };
      const recordApiName = (raw) => {
        if (typeof raw !== 'string') return;
        const clean = raw.replace(/\s+/g, ' ').trim();
        if (clean.length < 2 || clean.length > 60 || /^https?:\/\//i.test(clean) || /^\d+$/.test(clean) || BAD_NAME_RE.test(clean)) return;
        if (!window.__museApiName) window.__museApiName = clean;
      };

      // Track email/phone typed into login form so identity is immediately known upon login
      document.addEventListener('input', (ev) => {
        try {
          const el = ev.target;
          if (!el || el.tagName !== 'INPUT') return;
          const t = (el.type || '').toLowerCase();
          const n = ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.placeholder || '')).toLowerCase();
          if (t === 'email' || /email|邮箱|mail/.test(n)) {
            const v = (el.value || '').trim();
            if (isGoodEmail(v)) window.__museTypedEmail = v.toLowerCase();
          }
        } catch (_) {}
      }, true);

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
      window.__museSaveDetail = saveDetail;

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
          else if (topupVal) {
            const mp = topupVal.match(/(\d{1,3})\s*%/);
            if (mp) extraUsedPercent = Math.max(0, Math.min(100, parseInt(mp[1], 10)));
          }
          extraValue = topupVal || (extraUsedPercent !== null ? ('已使用 ' + extraUsedPercent + '%') : null);
          extraSubtext = '从不过期';
        }
        return { planLabel, planValue, planSubtext, planUsedPercent, extraLabel, extraValue, extraSubtext, extraUsedPercent };
      };

      const SKIP_INSPECT_KEYS = new Set(['messages', 'message', 'conversation', 'conversations', 'turns', 'history', 'content', 'contents', 'prompt', 'prompts', 'choices', 'parts', 'examples', 'samples', 'suggestions', 'tool_calls', 'toolCalls', 'delta', 'deltas']);
      const EXPLICIT_EMAIL_KEYS = [
        'user_email', 'userEmail', 'contact_email', 'contactEmail',
        'primary_email', 'primaryEmail', 'email_address', 'emailAddress',
        'billing_email', 'billingEmail', 'customer_email', 'customerEmail',
        'login_email', 'loginEmail', 'account_email', 'accountEmail',
        'verified_email', 'verifiedEmail', 'display_label', 'displayLabel',
        'contact_point', 'contactPoint'
      ];
      const inspectNode = (node, depth, skipSub) => {
        if (!node || typeof node !== 'object' || depth > 10) return;
        if (Array.isArray(node)) { for (let i = 0; i < node.length && i < 30; i++) inspectNode(node[i], depth + 1, skipSub); return; }
        const looksLikeUserObj = (
          'user_id' in node || 'userId' in node || 'viewer_id' in node || 'viewerId' in node ||
          'account_id' in node || 'accountId' in node || 'subscription' in node ||
          'subscriptionType' in node || 'subscription_type' in node ||
          'linked_accounts' in node || 'linkedAccounts' in node ||
          'is_authenticated' in node || 'authenticated' in node || 'is_verified' in node ||
          'profile_pic_url' in node || 'profilePictureUrl' in node || 'avatar_url' in node || 'avatarUrl' in node
        );
        for (const ek of EXPLICIT_EMAIL_KEYS) {
          if (typeof node[ek] === 'string' && node[ek].includes('@')) recordApiEmail(node[ek]);
        }
        if (looksLikeUserObj && typeof node.email === 'string' && node.email.includes('@')) {
          recordApiEmail(node.email);
        }
        if (looksLikeUserObj) {
          for (const nk of ['display_name', 'displayName', 'full_name', 'fullName', 'username', 'user_name', 'userName', 'preferred_username']) {
            if (typeof node[nk] === 'string') recordApiName(node[nk]);
          }
          if (typeof node.avatar_url === 'string' && node.avatar_url.startsWith('http')) window.__museApiAvatar = node.avatar_url;
          if (typeof node.picture === 'string' && node.picture.startsWith('http')) window.__museApiAvatar = node.picture;
        }
        let nextSkip = Boolean(skipSub);
        if (!nextSkip) { const mapped = mapMuseSub(node); if (mapped) { saveDetail(mapped); nextSkip = true; } }
        const remCredits = node.remaining_credits ?? node.credits_remaining ?? node.credit_balance ?? node.quota_remaining;
        if (typeof remCredits === 'number' && Number.isFinite(remCredits)) {
          const total = node.total_credits ?? node.monthly_limit ?? node.quota_limit;
          if (typeof total === 'number' && total > 0) {
            const pct = Math.max(0, Math.min(100, Math.round((remCredits / total) * 100)));
            setQuota('剩余 ' + remCredits + '/' + total, pct);
          } else {
            setQuota('剩余额度 ' + remCredits, null);
          }
        }
        if (node.code === 'out_of_credits' || node.error === 'rate_limit_exceeded') {
          setQuota('额度已用尽', 0);
        }
        const keys = Object.keys(node);
        for (let i = 0; i < keys.length && i < 40; i++) {
          const k = keys[i];
          if (SKIP_INSPECT_KEYS.has(k)) continue;
          const v = node[k];
          if (v && typeof v === 'object') inspectNode(v, depth + 1, nextSkip);
        }
      };

      const inspectText = (txt) => {
        if (typeof txt !== 'string' || txt.length < 2 || txt.length > 600000) return;
        if (txt.includes('@')) {
          const keyedEmailRe = /\\?"(?:user_email|userEmail|contact_email|contactEmail|primary_email|primaryEmail|email_address|emailAddress|billing_email|billingEmail|customer_email|customerEmail|login_email|loginEmail|account_email|accountEmail|verified_email|verifiedEmail|display_label|displayLabel|contact_point|contactPoint)\\?"\s*:\s*\\?"([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\\?"/g;
          let km;
          while ((km = keyedEmailRe.exec(txt)) !== null) recordApiEmail(km[1]);
        }
        if (!/percent_used|percentUsed|quota_status|quotaStatus|usage_row_value_label|usageRowValueLabel|topup_balance|topupBalance|remaining_credits|credit_balance|out_of_credits|UNLIMITED|email|credits|allowance|balance|usage|tokens|billing|subscription|displayName|display_name/i.test(txt)) return;
        try { inspectNode(JSON.parse(txt), 0, false); return; } catch (_) {}
        const lines = txt.split('\n');
        for (let i = 0; i < lines.length && i < 400; i++) {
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
            if (src.includes('createServerReference')) {
              const reProf = /createServerReference\)\("([0-9a-f]{32,64})"[^)]*"((?:fetch|get)(?:User|Account|Profile|Viewer|Settings|Email|Identity|Me|CurrentUser|HatchUser|HatchProfile|HatchSettings|HatchEmail)[A-Za-z0-9_]*Action)"\)/g;
              let mp;
              while ((mp = reProf.exec(src)) !== null) {
                if (!Array.isArray(window.__museProfileActions)) window.__museProfileActions = [];
                if (!window.__museProfileActions.includes(mp[1]) && window.__museProfileActions.length < 6) {
                  window.__museProfileActions.push(mp[1]);
                }
              }
            }
          }
        }
      };

      // Critical: Hook globalThis.TURBOPACK getter/setter AND push() at document_start so chunks loaded later are ALWAYS intercepted!
      if (isMuseHost) {
        try {
          const tpArr = Array.isArray(globalThis.TURBOPACK) ? globalThis.TURBOPACK : [];
          tpArr.forEach(scanTpChunk);
          const origArrPush = Array.prototype.push;
          tpArr.push = function(...items) {
            items.forEach(scanTpChunk);
            return origArrPush.apply(this, items);
          };
          let tpRuntime = (!Array.isArray(globalThis.TURBOPACK) && globalThis.TURBOPACK) ? globalThis.TURBOPACK : null;
          if (tpRuntime && typeof tpRuntime.push === 'function') {
            const origObjPush = tpRuntime.push.bind(tpRuntime);
            tpRuntime.push = function(...items) {
              items.forEach(scanTpChunk);
              return origObjPush(...items);
            };
          } else {
            Object.defineProperty(globalThis, 'TURBOPACK', {
              configurable: true,
              enumerable: true,
              get() { return tpRuntime || tpArr; },
              set(val) {
                if (val && typeof val === 'object' && !Array.isArray(val) && typeof val.push === 'function') {
                  const origPush = val.push.bind(val);
                  val.push = function(...items) {
                    items.forEach(scanTpChunk);
                    return origPush(...items);
                  };
                  tpRuntime = val;
                  setTimeout(() => {
                    if (typeof window.__museRefreshBackendQuota === 'function') window.__museRefreshBackendQuota(false);
                    if (typeof window.__museRefreshIdentity === 'function') window.__museRefreshIdentity();
                  }, 1200);
                } else {
                  tpRuntime = val;
                }
              }
            });
          }
        } catch (_) {}

        window.__museVerifySession = async (force) => {
          if (authCheck.inflight) return;
          if (!force && authCheck.checkedAt && Date.now() - authCheck.checkedAt < 12000) return;
          const fetchFn = typeof origFetch === 'function' ? origFetch : window.fetch;
          if (typeof fetchFn !== 'function') return;
          authCheck.inflight = true;
          try {
            const r1 = await fetchFn.call(window, '/api/client-version', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
            if (r1 && r1.status === 401) { markAuthInvalid('client_version_401'); return; }
            if (r1 && r1.ok) {
              try { r1.clone().text().then(inspectText).catch(() => {}); } catch (_) {}
              const r2 = await fetchFn.call(window, '/api/auth/check', { method: 'POST', credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' } });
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
            if (!window.__museSubModId && window.__musePreloadModId && typeof tp.A === 'function') {
              await tp.A(window.__musePreloadModId).catch(() => {});
            }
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
          } catch (err) {
            const msg = String(err && (err.message || err));
            if (/401|403|unauthenticated|unauthorized|authentication required|checkpoint/i.test(msg)) {
              markAuthInvalid('muse_sub_auth');
            }
          } finally {
            window.__museQuotaInflight = false;
          }
        };

        window.__museRefreshIdentity = async () => {
          if (window.__museApiEmail || window.__museIdFetchDone || window.__museIdFetchInflight) return;
          window.__museIdFetchInflight = true;
          try {
            const fetchFn = typeof origFetch === 'function' ? origFetch : window.fetch;
            if (typeof fetchFn === 'function') {
              try {
                const chk = await fetchFn.call(window, '/api/auth/check', { method: 'POST', credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' } });
                if (chk && chk.ok) { const txt = await chk.text(); inspectText(txt); }
              } catch (_) {}
            }
            if (!window.__museApiEmail) {
              const tpGlobal = globalThis.TURBOPACK;
              if (tpGlobal && !Array.isArray(tpGlobal) && typeof tpGlobal.push === 'function') {
                if (!window.__museTp) {
                  tpGlobal.push(['__muse_init__', 999999991, (ctx) => { window.__museTp = ctx; }]);
                  tpGlobal.push(['__muse_run__', { otherChunks: [], runtimeModuleIds: [999999991] }]);
                }
                const tp = window.__museTp;
                if (tp && window.__musePreloadModId && typeof tp.A === 'function') {
                  try {
                    const preMod = await tp.A(window.__musePreloadModId).catch(() => null);
                    if (preMod && typeof preMod.preloadHatchSettingsData === 'function') {
                      const preRes = await Promise.resolve(preMod.preloadHatchSettingsData()).catch(() => null);
                      if (preRes) inspectNode(preRes, 0, false);
                    }
                  } catch (_) {}
                }
                if (!window.__museApiEmail && tp && tp.c && typeof tp.c.values === 'function' && Array.isArray(window.__museProfileActions)) {
                  let callServerFn = null;
                  for (const m of tp.c.values()) { if (m && m.exports && typeof m.exports.callServer === 'function') { callServerFn = m.exports.callServer; break; } }
                  if (callServerFn) {
                    for (const aid of window.__museProfileActions) {
                      try {
                        const actRes = await callServerFn(aid, []);
                        inspectNode(actRes, 0, false);
                        if (window.__museApiEmail) break;
                      } catch (_) {}
                    }
                  }
                }
              }
            }
          } catch (_) {}
          finally {
            window.__museIdFetchInflight = false;
            window.__museIdFetchDone = true;
          }
        };

        if (typeof origFetch === 'function') {
          const prevFetch = window.fetch;
          window.fetch = function(...args) {
            const reqUrl = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
            const p = prevFetch.apply(this, args);
            p.then((res) => {
              try {
                let reqPath = null;
                try {
                  const parsedUrl = new URL(reqUrl || '', location.origin);
                  if (parsedUrl.origin === location.origin && parsedUrl.pathname.startsWith('/api/')) reqPath = parsedUrl.pathname;
                } catch (_) {}
                const ct = (res.headers && res.headers.get('content-type')) || '';
                if (reqPath && reqPath !== '/api/logout' && reqPath !== '/api/auth/checkpoint/terminate' && !reqPath.startsWith('/api/falco') && reqPath !== '/api/metaconfig/exposure_sessionless' && !reqPath.startsWith('/api/marketing/')) {
                  if (res.status === 401) markAuthInvalid('http_401');
                  else if (res.status === 403) {
                    if (reqPath === '/api/auth/check') markAuthInvalid('auth_check_403');
                    else if (ct.includes('json')) {
                      res.clone().text().then((body) => {
                        if (/"type"\s*:\s*"checkpointRequired"|"error"\s*:\s*"Authentication required"|"invalidation"/i.test(body)) markAuthInvalid('auth_403');
                      }).catch(() => {});
                    }
                  } else if (res.ok && (reqPath === '/api/client-version' || reqPath === '/api/auth/check' || reqPath.startsWith('/api/messages') || reqPath.startsWith('/api/chat'))) {
                    markAuthOk();
                  }
                }
                if (!ct.includes('event-stream') && !ct.includes('ndjson') && (ct.includes('json') || ct.includes('text'))) {
                  res.clone().text().then(inspectText).catch(() => {});
                }
                if (reqUrl.includes('/api/chat') || reqUrl.includes('/api/messages')) {
                  clearTimeout(window.__musePostChatTimer);
                  window.__musePostChatTimer = setTimeout(() => {
                    if (typeof window.__museRefreshBackendQuota === 'function') window.__museRefreshBackendQuota(true);
                  }, 8000);
                }
              } catch (_) {}
            }).catch(() => {});
            return p;
          };
        }

        const OrigWS = window.WebSocket;
        if (typeof OrigWS === 'function') {
          window.WebSocket = new Proxy(OrigWS, {
            construct(target, args, newTarget) {
              const ws = Reflect.construct(target, args, newTarget);
              ws.addEventListener('message', (ev) => {
                if (typeof ev.data === 'string') inspectText(ev.data);
              });
              return ws;
            }
          });
        }

        // Auto-approve watcher
        const BASE_DANGER_RE = /删除|移除|注销|清空|退出登录|退出账户|确认退出|支付|付款|购买|订阅|充值|转账|密码|更改邮箱|停用|封禁|delete|remove|logout|log out|sign out|payment|purchase|billing|checkout|subscribe|charge|transfer|password|deactivate/i;
        const PROMPT_RE = /授权|审批|权限|批准|请求允许|请求执行|需要你的允许|需要您的允许|需要确认|是否(?:允许|批准|授权|同意)|要允许|你的助手想要|助手想要|approve|approval|authorize|permission|wants to|would like to|needs approval|allow\s+.{0,32}\bto\b/i;
        const SINGLE_APPROVE_BTN_RE = /^(?:允许(?!.*(?:始终|总是))[^，。！？]{0,10}|本次允许|仅允许一次|批准(?!.*(?:始终|总是))[^，。！？]{0,10}|同意(?:并继续)?|确认授权|确认允许|继续执行|allow(?!\s+always)(?:\s+(?:once|this\s+time))?|approve(?:\s+once)?|authorize|grant)$/i;
        const APPROVE_BTN_RE = /^(?:(?:允许|本次允许|仅允许一次|始终允许|总是允许|批准|始终批准)[^，。！？]{0,18}|同意(?:并继续)?|确认授权|确认允许|继续执行|(?:allow|always\s+allow|approve|always\s+approve|authorize|grant)(?:\s+[\w\s'-]{1,28})?)$/i;
        const REJECT_BTN_RE = /^(?:(?:拒绝|不允许|不批准)[^，。！？]{0,12}|取消|暂不|以后再说|(?:deny|decline|reject|don't allow)|cancel|never)$/i;
        const clickedAt = new WeakMap();
        const getLbl = (b) => ((b.innerText || b.textContent || b.getAttribute('aria-label') || '') + '').replace(/\s+/g, ' ').trim();
        const isDanger = (txt) => {
          if (BASE_DANGER_RE.test(txt)) return true;
          const extra = window.__museAutoApproveExtraDanger || '';
          return extra ? extra.split(/[,，\n]+/).map((w) => w.trim()).filter(Boolean).some((w) => txt.toLowerCase().includes(w.toLowerCase())) : false;
        };
        const findApprovalTarget = () => {
          const scopes = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog, [class*="permission" i], [class*="approval" i]'));
          for (const box of scopes) {
            const r = box.getBoundingClientRect();
            if (r.width < 120 || r.height < 40) continue;
            const txt = (box.innerText || '').trim();
            if (!txt || txt.length > 2500 || !PROMPT_RE.test(txt) || isDanger(txt)) continue;
            const btns = Array.from(box.querySelectorAll('button, [role="button"]')).filter((b) => !b.disabled && b.getBoundingClientRect().width >= 20);
            if (!btns.some((b) => REJECT_BTN_RE.test(getLbl(b)))) continue;
            const hit = btns.find((b) => SINGLE_APPROVE_BTN_RE.test(getLbl(b))) || btns.find((b) => APPROVE_BTN_RE.test(getLbl(b)));
            if (hit && !isDanger(getLbl(hit))) return hit;
          }
          return null;
        };
        window.__museFindAuthPrompt = findApprovalTarget;
        window.__museScanAutoApprove = () => {
          if (window.__museAutoApprove !== true) return false;
          const btn = findApprovalTarget();
          if (!btn) return false;
          const cd = Math.max(1500, Number(window.__museAutoApproveCooldownMs) || 4000);
          const prev = clickedAt.get(btn) || 0;
          if (Date.now() - prev < cd) return false;
          clickedAt.set(btn, Date.now());
          btn.click();
          return true;
        };
        setInterval(() => { try { if (window.__museAutoApprove === true) window.__museScanAutoApprove(); } catch (_) {} }, 1400);

        // Quick /slash Skill palette inside Muse composer
        const ensurePalette = () => {
          let el = document.getElementById('__muse_slash_palette__');
          if (el) return el;
          el = document.createElement('div');
          el.id = '__muse_slash_palette__';
          Object.assign(el.style, {
            position: 'fixed', zIndex: '2147483647', minWidth: '280px', maxWidth: '420px', maxHeight: '260px',
            overflowY: 'auto', borderRadius: '12px', background: 'rgba(18, 22, 34, 0.96)', color: '#f3f4f6',
            border: '1px solid rgba(148,163,184,0.28)', boxShadow: '0 14px 36px rgba(0,0,0,0.42)',
            padding: '6px', display: 'none', fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif', fontSize: '12.5px'
          });
          document.documentElement.appendChild(el);
          return el;
        };
        const setVal = (el, text) => {
          if (el.tagName === 'TEXTAREA') {
            const desc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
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
              row.onmouseenter = () => { row.style.background = 'rgba(0,100,224,0.32)'; };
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
      const mk = (p) => JSON.stringify(Object.assign({
        auth: false, loggedOut: false, staleSession: false, pageError: '',
        email: '', emailAuthoritative: false, typed: window.__museTypedEmail || '',
        displayName: '', avatar: '', botStatus: 'idle',
        quotaText: '', quotaPct: null, quotaDetail: null
      }, p));
      if (document.readyState === 'loading') return mk({});
      const bad = /^(support|privacy|help|legal|press|noreply|no-reply|info|security|contact|abuse|feedback|sales|terms|hello|team|admin|postmaster|notifications)@/i;
      const prov = /@(?:[a-z0-9-]+\.)?(?:muse\.ai|meta\.com|facebook\.com)$/i;
      const emailRe = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
      const cands = [];
      const push = (raw) => { if (typeof raw === 'string' && raw.includes('@')) { const m = raw.match(emailRe); if (m) cands.push(...m); } };
      const bodyText = (document.body && document.body.innerText) || '';

      if (isMetaCenter) {
        if (/Log in to Meta|登录\s*Meta|Create a Meta account|创建\s*Meta\s*账户|Sign up for Meta/i.test(bodyText)) {
          return mk({ loggedOut: true });
        }
        push(bodyText);
        const valid = [...new Set(cands.map((c) => c.toLowerCase()))].filter((c) => !bad.test(c) && !c.endsWith('@example.com') && !c.endsWith('@sentry.io'));
        return mk({ email: valid.find((e) => !prov.test(e)) || valid[0] || '', emailAuthoritative: true });
      }
      if (!isMuse) return mk({});

      const hasComposer = Array.from(document.querySelectorAll('textarea, [contenteditable="true"]')).some((el) => !el.disabled && el.getBoundingClientRect().width > 120);
      if (/^\/(login|signin|signup|auth)\b/.test(path)) return mk({ loggedOut: true });
      if (!hasComposer && !/^\/(settings|profile|account)\b/.test(path) && /登录或创建账户|登录\s*Muse|Log in to Muse|Log in or sign up|Continue with email|输入验证码|verification code/i.test(bodyText)) return mk({ loggedOut: true });
      if (/^\/blocked\b/.test(path)) return mk({ pageError: '账号需安全验证或受限，请在右侧页面处理' });

      const isDegradedSettings = /^\/(settings|profile|account)\b/.test(path) &&
        /(?:Meta\s*账户|Meta\s*Account)/i.test(bodyText) &&
        /(?:帮助与支持|Help\s*&\s*support)/i.test(bodyText) &&
        /(?:^|\n)\s*(?:退出|Log out)\s*(?:\n|$)/i.test(bodyText) &&
        !/订阅|使用量|用量|Subscription|Usage|Billing/i.test(bodyText);

      if (typeof window.__museRefreshBackendQuota === 'function') window.__museRefreshBackendQuota(false);
      if (typeof window.__museVerifySession === 'function') window.__museVerifySession(false);
      if (!window.__museApiEmail && typeof window.__museRefreshIdentity === 'function') window.__museRefreshIdentity();

      if (isDegradedSettings) {
        if (!window.__museAuthCheck || window.__museAuthCheck.inflight || !window.__museAuthCheck.checkedAt) return mk({});
        if (window.__museAuthCheck.status === 'invalid') return mk({ loggedOut: true, staleSession: true });
        return mk({ pageError: '登录态异常，请退出或清理重登' });
      }
      if (!hasComposer && window.__museAuthCheck && window.__museAuthCheck.status === 'invalid') return mk({ loggedOut: true, staleSession: true });
      if (!hasComposer && !/^\/(settings|profile|account)\b/.test(path) && (!window.__museAuthCheck || window.__museAuthCheck.status !== 'ok')) return mk({});

      if (window.__museApiEmail) cands.push(window.__museApiEmail);

      // Extract ONLY explicitly keyed user-profile email fields from __next_f (never unkeyed chat/demo strings!)
      try {
        if (Array.isArray(self.__next_f)) {
          const nfLen = self.__next_f.length;
          if (window.__museNextFLen !== nfLen) {
            window.__museNextFLen = nfLen;
            const nfEmails = [];
            const keyedEmailRe = /\\?"(?:user_email|userEmail|contact_email|contactEmail|primary_email|primaryEmail|email_address|emailAddress|billing_email|billingEmail|customer_email|customerEmail|login_email|loginEmail|account_email|accountEmail|verified_email|verifiedEmail|display_label|displayLabel|contact_point|contactPoint)\\?"\s*:\s*\\?"([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\\?"/g;
            for (let i = 0; i < nfLen; i++) {
              const entry = self.__next_f[i];
              const s = Array.isArray(entry) && typeof entry[1] === 'string' ? entry[1] : (typeof entry === 'string' ? entry : '');
              if (s && s.includes('@') && s.length < 180000) {
                let km;
                while ((km = keyedEmailRe.exec(s)) !== null) nfEmails.push(km[1]);
              }
            }
            window.__museNextFEmails = nfEmails;
          }
          if (Array.isArray(window.__museNextFEmails)) cands.push(...window.__museNextFEmails);
        }
      } catch (_) {}

      if (/^\/(settings|profile|account)\b/.test(path)) push(bodyText);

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
        if (!isVideo && srcKey && window.__museAvatarKey === srcKey && window.__museAvatarData) return window.__museAvatarData;
        try {
          const sw = isVideo ? target.videoWidth : target.naturalWidth;
          const sh = isVideo ? target.videoHeight : target.naturalHeight;
          if (!sw || !sh) return window.__museApiAvatar || window.__museAvatarData || '';
          const size = 72;
          const canvas = document.createElement('canvas');
          canvas.width = size; canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) return window.__museApiAvatar || window.__museAvatarData || '';
          const side = Math.min(sw, sh);
          ctx.drawImage(target, (sw - side) / 2, (sh - side) / 2, side, side, 0, 0, size, size);
          const px = ctx.getImageData(0, 0, size, size).data;
          let visible = 0;
          for (let i = 3; i < px.length; i += 64) { if (px[i] > 12) { visible++; if (visible >= 4) break; } }
          if (visible < 4) return window.__museApiAvatar || window.__museAvatarData || '';
          let dataUrl = canvas.toDataURL('image/webp', 0.85);
          if (!dataUrl || !dataUrl.startsWith('data:image/') || dataUrl.length < 32) dataUrl = canvas.toDataURL('image/png');
          if (dataUrl && dataUrl.startsWith('data:image/') && dataUrl.length < 60000) {
            window.__museAvatarKey = srcKey;
            window.__museAvatarData = dataUrl;
            return dataUrl;
          }
        } catch (_) {}
        if (!isVideo && target.src && target.src.startsWith('http')) return target.src;
        return window.__museApiAvatar || window.__museAvatarData || '';
      };

      // Live Muse bot status: needs_auth > working > idle
      let botStatus = 'idle';
      if (typeof window.__museFindAuthPrompt === 'function' && window.__museFindAuthPrompt()) {
        botStatus = 'needs_auth';
      } else {
        const stopBtn = Array.from(document.querySelectorAll('button[aria-label*="停止"], button[aria-label*="Stop" i], button[data-testid*="stop" i], [aria-busy="true"]'))
          .some((el) => { const r = el.getBoundingClientRect(); return r.width >= 12 && r.height >= 12; });
        const hatchBusy = Array.from(document.querySelectorAll('[data-hatch-status], [data-agent-status], [class*="thinking" i], [class*="working" i]'))
          .some((el) => {
            const st = ((el.getAttribute('data-hatch-status') || el.getAttribute('data-agent-status') || el.innerText || '') + '').toLowerCase();
            return /work|think|search|run|generat|stream|busy|思考|工作中|搜索中|生成中|处理中/.test(st) && el.getBoundingClientRect().width > 0;
          });
        if (stopBtn || hatchBusy) botStatus = 'working';
      }

      const avatar = extractLiveAvatar();
      let detail = window.__museQuotaDetail || null;
      if (!detail) { try { const c = localStorage.getItem('__muse_cached_quota_detail_v2__'); if (c) detail = JSON.parse(c); } catch (_) {} }
      const quotaText = detail ? (detail.planValue || detail.planLabel) : ((window.__museQuota && window.__museQuota.text) || '');
      const quotaPct = detail && typeof detail.planUsedPercent === 'number' ? Math.max(0, Math.min(100, 100 - detail.planUsedPercent)) : (window.__museQuota ? window.__museQuota.pct : null);
      return mk({ auth: true, email: foundEmail, displayName: window.__museApiName || '', avatar, botStatus, quotaText, quotaPct, quotaDetail: detail });
    } catch (_) {
      return JSON.stringify({ auth: false, loggedOut: false, staleSession: false, pageError: '', email: '', emailAuthoritative: false, typed: '', displayName: '', avatar: '', botStatus: 'idle', quotaText: '', quotaPct: null, quotaDetail: null });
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
          composer.textContent = promptText;
          composer.dispatchEvent(new Event('input', { bubbles: true }));
        }
        setTimeout(() => {
          let btn = null;
          for (const sel of (adapter.sendButtonSelectors || [])) {
            try { const list = Array.from(document.querySelectorAll(sel)).filter((b) => !b.disabled && isVis(b, 18, 18)); if (list.length) { btn = list[list.length - 1]; break; } } catch (_) {}
          }
          if (btn) btn.click();
          else composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        }, 120);
        return JSON.stringify({ ok: true, status: 'sent', error: '' });
      } catch (err) {
        return JSON.stringify({ ok: false, status: 'error', error: String(err && (err.message || err)) });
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
        if (!job) return JSON.stringify({ state: 'error', text: '', error: '任务已丢失' });
        if (window.__museAutoApprove === true && typeof window.__museScanAutoApprove === 'function') window.__museScanAutoApprove();
        if (typeof window.__museFindAuthPrompt === 'function' && window.__museFindAuthPrompt()) return JSON.stringify({ state: 'needs_auth', text: job.lastText || '', error: '需要手动点击授权确认' });
        const mainEl = document.querySelector('main, [role="main"]') || document.body;
        const fullText = (mainEl && mainEl.innerText ? mainEl.innerText : '').trim();
        const stopActive = (adapter.stopButtonSelectors || []).some((sel) => { try { return Array.from(document.querySelectorAll(sel)).some((el) => el.getBoundingClientRect().width >= 12); } catch (_) { return false; } });
        let extracted = '';
        const marker = '（请直接回答「当前问题」，不要复述上方方括号标题）';
        const markerParts = fullText.split(marker);
        if (markerParts.length - 1 > job.baselineMarkerCount) {
          extracted = markerParts[markerParts.length - 1].trim();
        } else if (job.promptNeedle) {
          const idx = fullText.lastIndexOf(job.promptNeedle);
          if (idx >= 0) extracted = fullText.slice(idx + job.promptNeedle.length).trim();
        }
        const words = (adapter.transientStatusWords || []).map((w) => w.toLowerCase());
        const cleanLines = extracted.split('\\n').map((l) => l.trim()).filter((l) => l && !words.includes(l.toLowerCase()));
        extracted = cleanLines.join('\\n').trim();
        const now = Date.now();
        if (extracted && extracted !== job.lastText) { job.lastText = extracted; job.lastChangedAt = now; }
        const elapsed = now - job.startedAt;
        const quietMs = now - Math.max(job.lastChangedAt, job.lastDomMutAt);
        const net = window.__museNet;
        const streamBusy = net && Array.isArray(net.entries) && net.entries.some((e) => e.id > job.netStartSeq && e.isStream && !e.done && now - e.updatedAt < 12000);
        if (stopActive || streamBusy) return JSON.stringify({ state: 'streaming', text: job.lastText || '', error: '' });
        if (job.lastText && quietMs >= 3200) {
          if (job.observer) { try { job.observer.disconnect(); } catch (_) {} }
          delete window.__museGroupJobs[jobId];
          return JSON.stringify({ state: 'done', text: job.lastText, error: '' });
        }
        if (elapsed > 110000) {
          if (job.observer) { try { job.observer.disconnect(); } catch (_) {} }
          delete window.__museGroupJobs[jobId];
          if (job.lastText) return JSON.stringify({ state: 'done', text: job.lastText, error: '' });
          return JSON.stringify({ state: 'error', text: '', error: '等待 Muse 回复超时' });
        }
        return JSON.stringify({ state: 'streaming', text: job.lastText || '', error: '' });
      } catch (err) {
        return JSON.stringify({ state: 'error', text: '', error: String(err && (err.message || err)) });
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
        const list = Array.from(document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]'))
          .filter((el) => !el.disabled && !el.readOnly && el.getBoundingClientRect().width >= 80);
        const el = list.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
        if (!el) return JSON.stringify({ ok: false, error: '未在当前页面找到 Muse 输入框' });
        el.focus();
        if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
          const desc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
          const cur = (el.value || '').trim();
          const next = cur ? (cur + '\\n\\n' + text) : text;
          if (desc && desc.set) desc.set.call(el, next); else el.value = next;
          el.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
          const cur = (el.textContent || '').trim();
          el.textContent = cur ? (cur + '\\n\\n' + text) : text;
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (autoSubmit) {
          setTimeout(() => {
            const btn = document.querySelector('button[aria-label*="发送"], button[aria-label*="Send" i], button[type="submit"]');
            if (btn && !btn.disabled) btn.click();
          }, 120);
        }
        return JSON.stringify({ ok: true });
      } catch (err) {
        return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
      }
    })();
    """
  }

  static let exportConversationJs: String = #"""
  (() => {
    try {
      const nodes = Array.from(document.querySelectorAll('[data-message-author-role], [data-testid*="message" i], article'));
      const messages = [];
      const seen = new Set();
      for (const n of nodes) {
        const txt = (n.innerText || '').trim();
        if (!txt || txt.length < 2 || seen.has(txt)) continue;
        seen.add(txt);
        const role = n.getAttribute('data-message-author-role') || (n.matches('[data-testid*="user" i]') ? 'user' : 'assistant');
        messages.push({ role, content: txt });
      }
      if (!messages.length) {
        const main = document.querySelector('main') || document.body;
        const txt = (main && main.innerText ? main.innerText : '').trim();
        if (txt) messages.push({ role: 'page', content: txt });
      }
      return JSON.stringify({ ok: true, title: document.title || 'Muse Conversation', url: location.href, messages });
    } catch (err) {
      return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
    }
  })();
  """#
}
