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
      let nextId = -1;
      const timers = new Map();
      window.requestAnimationFrame = (cb) => {
        if (typeof cb !== 'function') return 0;
        if (document.visibilityState === 'hidden' || window.__museBgSuspended === true) {
          const id = nextId--;
          const tid = setTimeout(() => { timers.delete(id); cb(performance.now()); }, 32);
          timers.set(id, tid);
          return id;
        }
        return origRaf(cb);
      };
      window.cancelAnimationFrame = (id) => {
        if (timers.has(id)) {
          clearTimeout(timers.get(id));
          timers.delete(id);
          return;
        }
        if (origCancel) origCancel(id);
      };
    } catch (_) {}
  })();
  """#

  /// Ultra-safe background quiet mode: ONLY suppresses pure third-party analytics/telemetry beacons
  /// while a warm view is hidden; never touches first-party muse.ai APIs, heartbeats, WebSockets, or EventSource.
  static let backgroundSuspendInitJs: String = #"""
  (() => {
    try {
      if (window.__museBgSuspendInstalled) return;
      window.__museBgSuspendInstalled = true;
      window.__museBgSuspended = false;

      const BG_NOISE_FETCH_RE = /google-analytics|googletagmanager|\/cdn-cgi\/rum|\/otlp\/|\/pixel\//i;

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
      const authCheck = window.__museAuthCheck || { status: 'unknown', reason: '', checkedAt: 0, inflight: false, failCount: 0 };
      window.__museAuthCheck = authCheck;

      const markAuthInvalid = (reason) => {
        authCheck.failCount = (authCheck.failCount || 0) + 1;
        authCheck.reason = String(reason || 'unauthorized');
        authCheck.checkedAt = Date.now();
        // Require at least 2 confirmed core-auth 401 failures before flipping to invalid,
        // preventing transient proxy/WAF/network blips from showing false "logged out".
        if (authCheck.failCount >= 2) {
          authCheck.status = 'invalid';
          window.__museQuota = null; window.__museQuotaDetail = null; window.__museScheduledTasks = [];
          try {
            localStorage.removeItem('__muse_cached_quota__');
            localStorage.removeItem('__muse_cached_quota_detail_v2__');
            localStorage.removeItem('__muse_cached_scheduled_tasks_v1__');
          } catch (_) {}
        }
      };
      const markAuthOk = () => { authCheck.failCount = 0; authCheck.status = 'ok'; authCheck.reason = ''; authCheck.checkedAt = Date.now(); };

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
      const saveDetail = (detail, isAuthoritative) => {
        if (!detail || !detail.planLabel) return;
        if (!isAuthoritative && window.__museQuotaDetail && window.__museQuotaAuthAt && (Date.now() - window.__museQuotaAuthAt) < 600000) {
          const curPct = window.__museQuotaDetail.planUsedPercent;
          const nextPct = detail.planUsedPercent;
          if (typeof curPct === 'number' && (typeof nextPct !== 'number' || nextPct < curPct)) return;
        }
        if (isAuthoritative) window.__museQuotaAuthAt = Date.now();
        window.__museQuotaDetail = detail;
        try { localStorage.setItem('__muse_cached_quota_detail_v2__', JSON.stringify(detail)); } catch (_) {}
        const rem = typeof detail.planUsedPercent === 'number' ? Math.max(0, Math.min(100, 100 - detail.planUsedPercent)) : null;
        setQuota(detail.planValue || detail.planLabel, rem);
      };
      window.__museSaveDetail = saveDetail;

      const SCHED_CACHE_KEY = '__muse_cached_scheduled_tasks_v1__';
      const SCHED_SIGNAL_RE = /scheduled_task|scheduledTask|ScheduledTask|upcoming_task|upcomingTask|UpcomingTask|recurring_task|recurringTask|goal_scheduled_task|GoalScheduledTask|cron_expression|cronExpression|recurrence_rule|recurrenceRule|next_run_at|nextRunAt|next_execution_at|nextExecutionAt|schedule_description|scheduleDescription|schedule_text|scheduleText|human_agent_tasks|humanAgentTasks/i;
      const SCHED_SKIP_KEYS = new Set([
        'messages', 'message', 'conversation', 'conversations', 'turns', 'history',
        'tool_calls', 'toolCalls', 'deltas', 'delta', 'chunks', 'embeddings', 'style', 'styles',
        '_owner', '_store', 'return', 'sibling', 'child', 'alternate', 'stateNode'
      ]);
      const SCHED_CONTAINER_KEY_RE = /(?:scheduled_?tasks?|upcoming_?tasks?|recurring_?tasks?|goal_?scheduled_?tasks?|cron_?jobs?|automations?|routines?|reminders?|human_?agent_?tasks?)/i;
      const SCHED_TYPE_RE = /(?:scheduled_?task|upcoming_?task|recurring_?task|goal_?scheduled_?task|cron_?job|automation|routine)/i;
      const UUID_ONLY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      const fmtSchedTime = (raw) => {
        if (raw == null || raw === '') return '';
        let d = null;
        if (typeof raw === 'number' && Number.isFinite(raw) && raw > 1000000000) {
          d = new Date(raw > 100000000000 ? raw : raw * 1000);
        } else if (typeof raw === 'string') {
          const s = raw.trim();
          if (/^\d{10,13}$/.test(s)) {
            const n = Number(s);
            d = new Date(n > 100000000000 ? n : n * 1000);
          } else if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
            d = new Date(s);
          } else {
            return s.slice(0, 40);
          }
        }
        if (!d || Number.isNaN(d.getTime())) return '';
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        const hh = String(d.getHours()).padStart(2, '0');
        const mi = String(d.getMinutes()).padStart(2, '0');
        return `${mm}-${dd} ${hh}:${mi}`;
      };

      const fmtSchedSpec = (val) => {
        if (!val) return '';
        if (typeof val === 'string') return val.replace(/\s+/g, ' ').trim().slice(0, 64);
        if (typeof val === 'object' && !Array.isArray(val)) {
          const parts = [];
          for (const k of ['description', 'label', 'text', 'human', 'summary', 'cron', 'cron_expression', 'cronExpression', 'rrule', 'frequency', 'cadence', 'interval', 'time', 'timeOfDay', 'time_of_day']) {
            if (typeof val[k] === 'string' && val[k].trim()) parts.push(val[k].trim());
          }
          if (parts.length) return parts.slice(0, 2).join(' · ').slice(0, 64);
        }
        return '';
      };

      const normalizeSchedStatus = (node) => {
        const raw = node.status ?? node.state ?? node.task_status ?? node.taskStatus;
        if (typeof raw === 'string' && raw.trim()) {
          const low = raw.trim().toLowerCase();
          if (low === 'deleted' || low === 'cancelled' || low === 'canceled' || low === 'archived') return '__drop__';
          if (low === 'active' || low === 'enabled' || low === 'scheduled' || low === 'running' || low === 'pending' || low === 'upcoming') return '已启用';
          if (low === 'paused' || low === 'disabled' || low === 'inactive') return '已暂停';
          if (low === 'completed' || low === 'done' || low === 'finished') return '已完成';
          return raw.trim().slice(0, 24);
        }
        if (node.is_deleted === true || node.deleted === true) return '__drop__';
        if (node.paused === true || node.is_paused === true || node.isPaused === true) return '已暂停';
        if (node.enabled === false || node.is_enabled === false || node.isEnabled === false || node.active === false || node.is_active === false || node.isActive === false) return '已暂停';
        return '已启用';
      };

      const extractScheduledTasksFromNode = (root, out, seen, sourceLabel) => {
        if (!root || typeof root !== 'object') return;
        const visited = new WeakSet();
        let steps = 0;
        const isBillingOrPlanObj = (node) => {
          try {
            if ('subscription' in node || 'subscriptionType' in node || 'subscription_type' in node ||
                'price' in node || 'currency' in node || 'billing_cycle' in node || 'billingCycle' in node ||
                'plan_id' in node || 'planId' in node || 'quotaStatus' in node || 'quota_status' in node ||
                'percentUsed' in node || 'percent_used' in node || 'topupBalance' in node || 'topup_balance' in node) return true;
            const tn = String(node.__typename || node.type || '');
            if (/subscription|billing|plan|tier|price|invoice|quota|usage/i.test(tn)) return true;
          } catch (_) { return true; }
          return false;
        };
        const walk = (node, depth, inTaskContainer) => {
          if (!node || typeof node !== 'object' || depth > 10 || steps > 1200 || out.length >= 30) return;
          try {
            if (typeof Node !== 'undefined' && node instanceof Node) return;
            if (typeof Window !== 'undefined' && node instanceof Window) return;
            if (node === window || node === document) return;
          } catch (_) { return; }
          try {
            if (visited.has(node)) return;
            visited.add(node);
          } catch (_) { return; }
          steps++;
          if (Array.isArray(node)) {
            for (let i = 0; i < node.length && i < 60 && out.length < 30; i++) {
              try { walk(node[i], depth + 1, inTaskContainer); } catch (_) {}
            }
            return;
          }
          try {
            if (isBillingOrPlanObj(node)) return;
            const typeStr = String(node.__typename || node.type || node.kind || '');
            const isExplicitType = SCHED_TYPE_RE.test(typeStr);
            const hasStrongScheduleField = Boolean(
              node.cron != null || node.cron_expression != null || node.cronExpression != null ||
              node.rrule != null || node.recurrence != null || node.recurrence_rule != null || node.recurrenceRule != null ||
              node.schedule_text != null || node.scheduleText != null ||
              node.schedule_description != null || node.scheduleDescription != null ||
              node.schedule_label != null || node.scheduleLabel != null ||
              node.next_run_at != null || node.nextRunAt != null ||
              node.next_execution_at != null || node.nextExecutionAt != null ||
              node.scheduled_at != null || node.scheduledAt != null ||
              node.scheduled_for != null || node.scheduledFor != null ||
              node.trigger_at != null || node.triggerAt != null ||
              node.is_recurring === true || node.isRecurring === true
            );
            const hasContextScheduleField = (isExplicitType || inTaskContainer) && Boolean(
              node.schedule != null || node.cadence != null || node.frequency != null
            );
            if (hasStrongScheduleField || hasContextScheduleField || isExplicitType || inTaskContainer) {
              let title = '';
              for (const tk of ['title', 'name', 'label', 'summary', 'task_name', 'taskName', 'goal_title', 'goalTitle', 'subject', 'prompt', 'instruction', 'instructions', 'description']) {
                const tv = node[tk];
                if (typeof tv === 'string' && tv.trim().length >= 2) {
                  const cand = tv.replace(/\s+/g, ' ').trim();
                  if (!/^https?:\/\//i.test(cand) && !UUID_ONLY_RE.test(cand)) {
                    title = cand.slice(0, 90);
                    break;
                  }
                }
              }
              const nextRun = fmtSchedTime(
                node.next_run_at ?? node.nextRunAt ?? node.next_execution_at ?? node.nextExecutionAt ??
                node.scheduled_at ?? node.scheduledAt ?? node.scheduled_for ?? node.scheduledFor ??
                node.trigger_at ?? node.triggerAt ?? node.run_at ?? node.runAt
              );
              let schedule =
                fmtSchedSpec(node.schedule_description ?? node.scheduleDescription) ||
                fmtSchedSpec(node.schedule_text ?? node.scheduleText) ||
                fmtSchedSpec(node.schedule_label ?? node.scheduleLabel) ||
                fmtSchedSpec(node.recurrence_description ?? node.recurrenceDescription) ||
                fmtSchedSpec(node.schedule) ||
                fmtSchedSpec(node.recurrence_rule ?? node.recurrenceRule ?? node.recurrence) ||
                fmtSchedSpec(node.rrule) ||
                fmtSchedSpec(node.cron_expression ?? node.cronExpression ?? node.cron) ||
                fmtSchedSpec(node.cadence ?? node.frequency ?? node.interval);
              if (!schedule && nextRun) schedule = '下次 ' + nextRun;
              if (title && (schedule || isExplicitType || inTaskContainer)) {
                const status = normalizeSchedStatus(node);
                if (status !== '__drop__') {
                  const key = title.toLowerCase();
                  if (!seen.has(key)) {
                    seen.add(key);
                    out.push({
                      title,
                      schedule: schedule || '定时执行',
                      status,
                      nextRun: nextRun || '',
                      source: sourceLabel || 'live',
                    });
                  }
                }
              }
            }
            const keys = Object.keys(node);
            for (let i = 0; i < keys.length && i < 48 && out.length < 30; i++) {
              const k = keys[i];
              if (SCHED_SKIP_KEYS.has(k)) continue;
              let v;
              try { v = node[k]; } catch (_) { continue; }
              if (v && typeof v === 'object') {
                walk(v, depth + 1, inTaskContainer || SCHED_CONTAINER_KEY_RE.test(k));
              }
            }
          } catch (_) {}
        };
        walk(root, 0, false);
      };

      const SCHED_CACHE_TTL_MS = 10 * 60 * 1000;
      const mergeScheduledTasksCache = (found, sourceLabel, replaceSource) => {
        if (!Array.isArray(found)) return;
        if (found.length === 0 && !replaceSource) return;
        const existing = Array.isArray(window.__museScheduledTasks) ? window.__museScheduledTasks : [];
        const byKey = new Map();
        for (const item of existing) {
          if (!item || !item.title) continue;
          if (replaceSource && item.source === sourceLabel) continue;
          byKey.set(String(item.title).toLowerCase(), item);
        }
        for (const item of found) {
          if (!item || !item.title) continue;
          byKey.set(String(item.title).toLowerCase(), {
            title: String(item.title).slice(0, 90),
            schedule: String(item.schedule || '定时执行').slice(0, 64),
            status: String(item.status || '已启用').slice(0, 24),
            nextRun: String(item.nextRun || '').slice(0, 40),
            source: sourceLabel || item.source || 'live',
          });
        }
        const merged = Array.from(byKey.values()).slice(0, 40);
        window.__museScheduledTasks = merged;
        try {
          localStorage.setItem(SCHED_CACHE_KEY, JSON.stringify({ updatedAtMs: Date.now(), tasks: merged }));
        } catch (_) {}
      };

      const inspectScheduledText = (txt, sourceLabel) => {
        if (typeof txt !== 'string' || txt.length < 16 || txt.length > 260000) return 0;
        if (!SCHED_SIGNAL_RE.test(txt)) return 0;
        const out = [];
        const seen = new Set();
        try {
          extractScheduledTasksFromNode(JSON.parse(txt), out, seen, sourceLabel);
        } catch (_) {
          const lines = txt.split('\n');
          for (let i = 0; i < lines.length && i < 500 && out.length < 30; i++) {
            const line = lines[i];
            if (!line || !SCHED_SIGNAL_RE.test(line)) continue;
            const idx = line.indexOf(':');
            const rest = (idx > 0 && idx < 16) ? line.slice(idx + 1).trim() : line.trim();
            if (rest.startsWith('{') || rest.startsWith('[')) {
              try { extractScheduledTasksFromNode(JSON.parse(rest), out, seen, sourceLabel); } catch (_) {}
            }
          }
        }
        if (out.length > 0) mergeScheduledTasksCache(out, sourceLabel);
        return out.length;
      };

      window.__museExtractScheduledTasksFromNode = extractScheduledTasksFromNode;
      window.__museMergeScheduledTasks = mergeScheduledTasksCache;
      try {
        const cachedRaw = localStorage.getItem(SCHED_CACHE_KEY);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw);
          if (parsed && Array.isArray(parsed.tasks) && parsed.tasks.length > 0 && (!parsed.updatedAtMs || (Date.now() - parsed.updatedAtMs) < SCHED_CACHE_TTL_MS)) {
            window.__museScheduledTasks = parsed.tasks.slice(0, 40);
          }
        }
      } catch (_) {}

      const mapMuseSub = (node, strict) => {
        if (!node || typeof node !== 'object') return null;
        const s = (node.subscription && typeof node.subscription === 'object' && node.subscription.usage) ? node.subscription : node;
        const u = s.usage;
        if (!u || typeof u !== 'object') return null;
        if (!('state' in u) && !('percentUsed' in u) && !('percent_used' in u) && !('quotaStatus' in u) && !('quota_status' in u)) return null;
        if (strict) {
          const hasSubMarker = Boolean(
            s.subscriptionType || s.subscription_type ||
            s.usageRowLabel || s.usage_row_label ||
            s.usageRowValueLabel || s.usage_row_value_label ||
            s.statusSubtitle || s.topupRowLabel || s.topupRowValueLabel ||
            (s.tier && typeof s.tier === 'object') ||
            u.quotaStatus || u.quota_status ||
            u.resetsAt || u.resets_at
          );
          if (!hasSubMarker) return null;
        }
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

      const SKIP_INSPECT_KEYS = new Set([
        'messages', 'message', 'conversation', 'conversations', 'turns', 'history', 'content', 'contents',
        'prompt', 'prompts', 'choices', 'parts', 'examples', 'samples', 'suggestions', 'tool_calls', 'toolCalls', 'delta', 'deltas',
        // Never inspect third-party connected mailboxes / OAuth integrations / MCP connectors as the Meta login email
        'integrations', 'integration', 'connectors', 'connector', 'connected_accounts', 'connectedAccounts',
        'linked_accounts', 'linkedAccounts', 'third_party_accounts', 'thirdPartyAccounts',
        'oauth_accounts', 'oauthAccounts', 'external_accounts', 'externalAccounts',
        'mailboxes', 'mailbox', 'mail_accounts', 'mailAccounts', 'gmail', 'smtp', 'imap',
        'connections', 'connection', 'apps', 'tools', 'plugins', 'mcp', 'mcp_servers', 'mcpServers',
        'channels', 'channel', 'webhooks', 'recipients', 'senders', 'emails', 'from', 'to', 'cc', 'bcc'
      ]);
      const INTEGRATION_VAL_RE = /gmail|outlook|imap|smtp|oauth|connector|integration|mcp|calendar|drive|slack|notion|github|discord|telegram|whatsapp|mailbox|mail_account|email_tool/i;
      const isIntegrationObj = (node) => {
        if ('provider' in node || 'provider_id' in node || 'providerId' in node || 'connector_id' in node || 'connectorId' in node ||
            'integration_id' in node || 'integrationId' in node || 'oauth_provider' in node || 'oauthProvider' in node ||
            'scopes' in node || 'smtp_host' in node || 'imap_host' in node || 'mailbox_id' in node || 'mailboxId' in node ||
            'mcp_server' in node || 'mcpServer' in node || 'connection_id' in node || 'connectionId' in node) return true;
        for (const k of ['type', 'kind', 'service', 'app', 'source', 'tool', 'tool_name', 'toolName', 'connector', 'integration']) {
          if (typeof node[k] === 'string' && INTEGRATION_VAL_RE.test(node[k])) return true;
        }
        return false;
      };
      const EXPLICIT_EMAIL_KEYS = [
        'user_email', 'userEmail', 'primary_email', 'primaryEmail',
        'billing_email', 'billingEmail', 'customer_email', 'customerEmail',
        'login_email', 'loginEmail', 'account_email', 'accountEmail',
        'verified_email', 'verifiedEmail'
      ];
      const inspectNode = (node, depth, skipSub) => {
        if (!node || typeof node !== 'object' || depth > 10) return;
        if (Array.isArray(node)) { for (let i = 0; i < node.length && i < 30; i++) inspectNode(node[i], depth + 1, skipSub); return; }
        const integrationNode = isIntegrationObj(node);
        const looksLikeUserObj = !integrationNode && (
          'user_id' in node || 'userId' in node || 'viewer_id' in node || 'viewerId' in node ||
          'subscription' in node || 'subscriptionType' in node || 'subscription_type' in node ||
          'is_authenticated' in node || 'authenticated' in node
        );
        if (!integrationNode) {
          for (const ek of EXPLICIT_EMAIL_KEYS) {
            if (typeof node[ek] === 'string' && node[ek].includes('@')) recordApiEmail(node[ek]);
          }
          if (looksLikeUserObj && typeof node.email === 'string' && node.email.includes('@')) {
            recordApiEmail(node.email);
          }
        }
        if (looksLikeUserObj) {
          for (const nk of ['display_name', 'displayName', 'full_name', 'fullName', 'username', 'user_name', 'userName', 'preferred_username']) {
            if (typeof node[nk] === 'string') recordApiName(node[nk]);
          }
          if (typeof node.avatar_url === 'string' && node.avatar_url.startsWith('http')) window.__museApiAvatar = node.avatar_url;
          if (typeof node.picture === 'string' && node.picture.startsWith('http')) window.__museApiAvatar = node.picture;
        }
        let nextSkip = Boolean(skipSub);
        if (!nextSkip) { const mapped = mapMuseSub(node, true); if (mapped) { saveDetail(mapped, false); nextSkip = true; } }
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
        if (typeof txt !== 'string' || txt.length < 2 || txt.length > 180000) return;
        if (!/percent_used|percentUsed|quota_status|quotaStatus|usage_row_value_label|usageRowValueLabel|topup_balance|topupBalance|remaining_credits|credit_balance|out_of_credits|UNLIMITED|email|credits|allowance|balance|usage|tokens|billing|subscription|displayName|display_name/i.test(txt)) return;
        try { inspectNode(JSON.parse(txt), 0, false); return; } catch (_) {}
        const looksLikeConnectorPayload = /gmail|outlook|imap|smtp|oauth|connector|integration|connected_account|connectedAccount|mailbox|mcp_server|mcpServer/i.test(txt);
        if (txt.includes('@') && !looksLikeConnectorPayload) {
          const keyedEmailRe = /\\?"(?:user_email|userEmail|primary_email|primaryEmail|billing_email|billingEmail|customer_email|customerEmail|login_email|loginEmail|account_email|accountEmail|verified_email|verifiedEmail)\\?"\s*:\s*\\?"([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\\?"/g;
          let km;
          while ((km = keyedEmailRe.exec(txt)) !== null) recordApiEmail(km[1]);
        }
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
              const reSched = /createServerReference\)\("([0-9a-f]{32,64})"[^)]*"((?:fetch|get|list|load)[A-Za-z0-9_]*(?:Scheduled|Upcoming|Recurring|Cron|GoalScheduled|Automation)[A-Za-z0-9_]*Action)"\)/g;
              let ms;
              while ((ms = reSched.exec(src)) !== null) {
                if (!Array.isArray(window.__museScheduledActions)) window.__museScheduledActions = [];
                if (!window.__museScheduledActions.some((x) => x.id === ms[1]) && window.__museScheduledActions.length < 8) {
                  window.__museScheduledActions.push({
                    id: ms[1],
                    name: ms[2],
                    modId: (i > 0 && typeof chunk[i - 1] === 'number') ? chunk[i - 1] : null
                  });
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
          try { tpArr.forEach(scanTpChunk); } catch (_) {}
          const origArrPush = Array.prototype.push;
          tpArr.push = function(...items) {
            try { items.forEach(scanTpChunk); } catch (_) {}
            return origArrPush.apply(this, items);
          };
          let tpRuntime = (!Array.isArray(globalThis.TURBOPACK) && globalThis.TURBOPACK) ? globalThis.TURBOPACK : null;
          if (tpRuntime && typeof tpRuntime.push === 'function') {
            const origObjPush = tpRuntime.push.bind(tpRuntime);
            tpRuntime.push = function(...items) {
              try { items.forEach(scanTpChunk); } catch (_) {}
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
                    try { items.forEach(scanTpChunk); } catch (_) {}
                    return origPush(...items);
                  };
                  tpRuntime = val;
                  setTimeout(() => {
                    if (typeof window.__museRefreshBackendQuota === 'function') window.__museRefreshBackendQuota(false);
                    if (typeof window.__museRefreshIdentity === 'function') window.__museRefreshIdentity();
                    if (typeof window.__museRefreshScheduledTasks === 'function') window.__museRefreshScheduledTasks(false);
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
          const cooldown = (authCheck.status === 'ok' && !(authCheck.failCount > 0)) ? 120000 : 15000;
          if (!force && authCheck.checkedAt && Date.now() - authCheck.checkedAt < cooldown) return;
          const fetchFn = typeof origFetch === 'function' ? origFetch : window.fetch;
          if (typeof fetchFn !== 'function') return;
          authCheck.inflight = true;
          try {
            const r1 = await fetchFn.call(window, '/api/client-version', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
            if (r1 && r1.status === 401) { markAuthInvalid('client_version_401'); return; }
            if (r1 && r1.ok) {
              try { r1.clone().text().then(inspectText).catch(() => {}); } catch (_) {}
              const r2 = await fetchFn.call(window, '/api/auth/check', { method: 'POST', credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' } });
              // Only HTTP 401 confirms an expired session; 403 can be transient WAF/proxy/CSRF and must not log out.
              if (r2 && r2.status === 401) { markAuthInvalid('auth_check_401'); return; }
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
                const mapped = mapMuseSub(res, false);
                if (mapped) { markAuthOk(); window.__museQuotaFetchedAt = Date.now(); saveDetail(mapped, true); return; }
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
              const mapped = mapMuseSub(res, false);
              if (mapped) { markAuthOk(); window.__museQuotaFetchedAt = Date.now(); saveDetail(mapped, true); }
            }
          } catch (_) {
            // Do not invalidate login status when a Turbopack subscription action fails (e.g. rotated action hash or transient network/403 error).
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

        window.__museRefreshScheduledTasks = async (force) => {
          if (window.__museSchedInflight) return;
          if (!force && window.__museSchedFetchedAt && Date.now() - window.__museSchedFetchedAt < 45000) return;
          window.__museSchedInflight = true;
          try {
            const tpGlobal = globalThis.TURBOPACK;
            if (!tpGlobal || Array.isArray(tpGlobal) || typeof tpGlobal.push !== 'function') return;
            if (!window.__museTp) {
              tpGlobal.push(['__muse_init__', 999999991, (ctx) => { window.__museTp = ctx; }]);
              tpGlobal.push(['__muse_run__', { otherChunks: [], runtimeModuleIds: [999999991] }]);
            }
            const tp = window.__museTp;
            if (!tp) return;
            if ((!Array.isArray(window.__museScheduledActions) || window.__museScheduledActions.length === 0) && !window.__museSchedScriptsScanned) {
              window.__museSchedScriptsScanned = true;
              const reSched = /createServerReference\)\("([0-9a-f]{32,64})"[^)]*"((?:fetch|get|list|load)[A-Za-z0-9_]*(?:Scheduled|Upcoming|Recurring|Cron|GoalScheduled|Automation)[A-Za-z0-9_]*Action)"\)/g;
              for (const sc of Array.from(document.querySelectorAll('script[src*="/_next/static/"]'))) {
                if (!sc.src) continue;
                try {
                  const txt = await origFetch.call(window, sc.src, { cache: 'force-cache' }).then((r) => r.text());
                  if (!txt.includes('createServerReference')) continue;
                  let m;
                  while ((m = reSched.exec(txt)) !== null) {
                    if (!Array.isArray(window.__museScheduledActions)) window.__museScheduledActions = [];
                    if (!window.__museScheduledActions.some((x) => x.id === m[1]) && window.__museScheduledActions.length < 8) {
                      window.__museScheduledActions.push({ id: m[1], name: m[2], modId: null });
                    }
                  }
                } catch (_) {}
              }
            }
            const actions = Array.isArray(window.__museScheduledActions) ? window.__museScheduledActions : [];
            if (actions.length === 0) return;
            let callServerFn = null;
            if (tp.c && typeof tp.c.values === 'function') {
              for (const m of tp.c.values()) {
                if (m && m.exports && typeof m.exports.callServer === 'function') { callServerFn = m.exports.callServer; break; }
              }
            }
            const found = [];
            const seen = new Set();
            let succeededCount = 0;
            for (const act of actions) {
              try {
                let res = null;
                if (act.modId != null && typeof tp.i === 'function') {
                  const mod = tp.i(act.modId);
                  const fn = mod && (mod[act.name] || mod.default || Object.values(mod).find((x) => typeof x === 'function'));
                  if (typeof fn === 'function') res = await fn();
                } else if (callServerFn) {
                  res = await callServerFn(act.id, []);
                }
                if (res != null) {
                  succeededCount++;
                  extractScheduledTasksFromNode(res, found, seen, 'action');
                }
              } catch (_) {}
            }
            window.__museSchedFetchedAt = Date.now();
            if (succeededCount > 0) mergeScheduledTasksCache(found, 'action', true);
          } catch (_) {}
          finally {
            window.__museSchedInflight = false;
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
                let sameOriginPath = null;
                try {
                  const parsedUrl = new URL(reqUrl || '', location.origin);
                  if (parsedUrl.origin === location.origin) {
                    sameOriginPath = parsedUrl.pathname;
                    if (parsedUrl.pathname.startsWith('/api/')) reqPath = parsedUrl.pathname;
                  }
                } catch (_) {}
                const ct = (res.headers && res.headers.get('content-type')) || '';
                if (reqPath && reqPath !== '/api/logout' && reqPath !== '/api/auth/checkpoint/terminate' && !reqPath.startsWith('/api/falco') && reqPath !== '/api/metaconfig/exposure_sessionless' && !reqPath.startsWith('/api/marketing/')) {
                  // Only core auth endpoints returning 401 may increment auth failure count; never invalidate on arbitrary /api/* connector/widget 401/403s.
                  if (res.status === 401 && (reqPath === '/api/client-version' || reqPath === '/api/auth/check')) {
                    markAuthInvalid('core_auth_401');
                  } else if (res.ok && (reqPath === '/api/client-version' || reqPath === '/api/auth/check' || reqPath.startsWith('/api/messages') || reqPath.startsWith('/api/chat') || reqPath.startsWith('/api/conversations') || reqPath.startsWith('/api/threads'))) {
                    markAuthOk();
                  }
                }
                const isChatTraffic = !!(reqPath && (reqPath.startsWith('/api/chat') || reqPath.startsWith('/api/messages') || reqPath.startsWith('/api/conversations') || reqPath.startsWith('/api/threads') || reqPath.startsWith('/api/upload') || reqPath.startsWith('/api/files') || reqPath.startsWith('/api/media') || reqPath.startsWith('/api/attachments') || reqPath.startsWith('/api/spaces')));
                const isAccountMetaPath = !!(reqPath && /auth|account|profile|user|viewer|me\b|settings|billing|subscription|quota|usage|credit|client-version/i.test(reqPath));
                if (reqPath && !isChatTraffic && isAccountMetaPath && res.status !== 204 && !ct.includes('event-stream') && !ct.includes('ndjson') && !ct.includes('text/x-component') && (ct.includes('json') || ct.includes('text/plain'))) {
                  res.clone().text().then(inspectText).catch(() => {});
                }
                const isNoisyPath = !!(sameOriginPath && (sameOriginPath.startsWith('/_next/static/') || sameOriginPath.startsWith('/api/falco') || sameOriginPath.startsWith('/api/marketing/') || sameOriginPath === '/api/logout'));
                if (sameOriginPath && !isNoisyPath && res.ok && res.status !== 204 && !ct.includes('event-stream') && !ct.includes('ndjson') && (ct.includes('json') || ct.includes('text/x-component') || ct.includes('text/plain'))) {
                  res.clone().text().then((body) => { inspectScheduledText(body, 'fetch'); }).catch(() => {});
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
          const WS_QUOTA_RE = /percent_used|percentUsed|quota_status|quotaStatus|usage_row_value_label|usageRowValueLabel|topup_balance|topupBalance|remaining_credits|credit_balance|out_of_credits/;
          let lastWsInspectAt = 0;
          let lastWsSchedAt = 0;
          window.WebSocket = new Proxy(OrigWS, {
            construct(target, args, newTarget) {
              const ws = Reflect.construct(target, args, newTarget);
              ws.addEventListener('message', (ev) => {
                const data = ev.data;
                if (typeof data !== 'string' || data.length < 16 || data.length > 260000) return;
                const now = Date.now();
                if (data.length <= 120000 && now - lastWsInspectAt >= 3000 && WS_QUOTA_RE.test(data)) {
                  lastWsInspectAt = now;
                  inspectText(data);
                }
                if (now - lastWsSchedAt >= 1500 && SCHED_SIGNAL_RE.test(data)) {
                  lastWsSchedAt = now;
                  inspectScheduledText(data, 'ws');
                }
              });
              return ws;
            }
          });
        }

        // Auto-approve watcher (v2.3: audited MutationObserver + React PointerEvent click + strict modal safety + Muse Network privacy guard + zh-TW parity)
        const ACCOUNT_SAFETY_RE = /注销|註銷|退出登录|退出登入|登出|退出账户|退出帳戶|确认退出|確認登出|支付|付款|购买|購買|订阅|訂閱|充值|儲值|转账|轉帳|更改邮箱|更改信箱|停用|封禁|删除账号|刪除帳號|永久删除|永久刪除|额度恢复后自动生成|額度恢復後自動產生|logout|log out|sign out|payment|purchase|billing|checkout|subscribe|charge|transfer|deactivate|delete\s+account|auto[- ]?generate\s+when|schedule\s+when\s+quota/i;
        const NETWORK_PRIVACY_RE = /muse\s*network|connect\s+(?:your\s+)?muse\s+with|accept\s+(?:network\s+)?invite|share\s+(?:with|to)\s+(?:friends?|contacts?|others?|family|colleagues?)|send\s+(?:your\s+)?(?:calendar|schedule|personal|private)\s+(?:info|data|details)|external\s+contact|网络邀请|網路邀請|好友邀请|好友邀請|对外共享|對外共享|对外发送|對外發送|外部联系人|外部聯絡人|共享给.{0,12}(?:好友|联系人|聯絡人|同事|家人|对方|對方)|发送给.{0,12}(?:好友|联系人|聯絡人|同事|家人|对方|對方)|傳送給.{0,12}(?:好友|聯絡人|同事|家人|對方)/i;
        const DESTRUCTIVE_BTN_RE = /删除|刪除|移除|清空|清除|重置|重設|销毁|銷毀|格式化|注销|註銷|退出|登出|支付|付款|购买|購買|断开|中斷|斷開|撤销|撤銷|delete|remove|clear|reset|destroy|drop|erase|wipe|format|logout|sign out|pay|purchase|disconnect|revoke/i;
        const MODAL_DESTRUCTIVE_RE = /删除|刪除|移除|清空|清除|重置|重設|断开|中斷|斷開|撤销|撤銷|销毁|銷毀|格式化|delete|remove|clear\s+(?:all|chat|history|data)|reset|disconnect|revoke|destroy|erase|wipe/i;
        const DESTRUCTIVE_CMD_RE = /\brm\s+-[a-z]*r[a-z]*f|\bdrop\s+(?:table|database)\b|\btruncate\s+table\b|\bmkfs\b|\bformat\s+[a-z]:|清空全部|永久删除|永久刪除|删除所有|刪除所有|重置密码|重設密碼|修改密码|修改密碼/i;
        const PROMPT_RE = /授权|授權|审批|審批|审核|審核|需要审核|需要審核|待审核|待審核|核可|权限|權限|批准|请求允许|請求允許|請求核可|请求执行|請求執行|需要你的允许|需要您的允许|需要你的允許|需要您的允許|需要你的核可|需要您的核可|需要确认|需要確認|等待确认|等待確認|等待核可|待确认|待確認|待批准|待核可|是否(?:允许|允許|批准|核可|授权|授權|同意|运行|運行|执行|執行|使用)|要允许|要允許|要核可|允许\s*muse|允許\s*muse|核可\s*muse|(?:允许|允許|核可).{0,24}(?:打开|開啟|连接|連線|連結|访问|存取|造訪|执行|執行|运行|運行|读取|讀取|写入|寫入|调用|呼叫|发送|發送|傳送|创建|建立|修改|使用)|直接连接|直接連線|始终允许|始終允許|总是允许|總是允許|一律允許|全部允许|全部允許|运行命令|運行指令|执行命令|執行命令|執行指令|调用工具|呼叫工具|你的助手想要|你的助理想要|助手想要|助理想要|访问网站|存取網站|造訪網站|打开网站|開啟網站|访问该网站|允許存取|允许访问|浏览网页|瀏覽網頁|使用浏览器|使用瀏覽器|approve|approval|authorize|permission|(?:muse|assistant|agent)\s+(?:wants|would like)\s+to|needs (?:approval|review)|requires review|review required|waiting for (?:your )?(?:approval|confirmation|review)|confirm\s+(?:tool|command|action|execution|permission|access)|allow\s+muse|allow\s+.{0,32}\bto\b|direct\s+connection|always\s+allow|access\s+(?:this\s+)?(?:website|site|url|page)|visit\s+(?:this\s+)?(?:website|site|url)|run\s+(?:command|tool|script)|execute\s+(?:command|tool)|tool\s+(?:call|permission|approval)|use\s+(?:the\s+)?browser|grant\s+access/i;
        const SINGLE_APPROVE_BTN_RE = /^(?:(?:允许|允許)(?!.*(?:始终|始終|总是|總是|全部|一律))[^，。！？]{0,14}|本次(?:允许|允許|核可)|仅允许一次|僅允許一次|(?:允许|允許)一次|(?:允许|允許)(?:访问|存取|造訪)|允许本次访问|允許本次存取|(?:允许|允許)此网站|(?:允许|允許)此網站|(?:允许|允許)(?:运行|運行|执行|執行)|(?:批准|核可)(?!.*(?:始终|始終|总是|總是|全部|一律))[^，。！？]{0,12}|同意(?:并继续|並繼續)?|(?:确认|確認)(?:授权|授權|允许|允許|核可)|(?:继续|繼續)(?:执行|執行)|使用(?:浏览器|瀏覽器|工具)|运行|運行|执行|執行|接受|allow(?!\s+always)(?:\s+(?:once|this\s+time|access|this\s+site|command|tool))?|approve(?:\s+once)?|authorize|grant|accept(?:\s+once)?|use\s+(?:browser|tool)|run(?:\s+(?:once|command|tool))?)$/i;
        const ALWAYS_APPROVE_BTN_RE = /^(?:(?:总是|總是|始终|始終|永久|永遠|一直|全部|一律)(?:允许|允許|批准|核可|同意|接受|使用|运行|運行|执行|執行)[^，。！？]{0,36}|(?:允许|允許|批准|核可)[^，。！？]{0,12}(?:始终|始終|总是|總是|全部|一律|并记住|並記住|不再询问|不再詢問)[^，。！？]{0,24}|always(?:\s+(?:allow|approve|permit|trust|run|accept|use)(?:\s+[^，。！？!?\n]{0,48})?)?|(?:yes,\s*)?always(?:\s+allow)?|(?:allow|approve)\s+(?:always|all|for\s+this\s+(?:site|session|chat|conversation|thread|tool|domain)|every\s+time)(?:\s+[^，。！？!?\n]{0,36})?)$/i;
        const ALWAYS_CHECKBOX_RE = /(?:always\s*(?:allow|approve|permit)|don'?t\s+ask\s+again|remember(?:\s+(?:this|my\s+choice))?|始终允许|始終允許|总是允许|總是允許|不再询问|不再詢問|记住此选择|記住此選擇)/i;
        const APPROVE_BTN_RE = /^(?:(?:允许|允許|本次允许|本次允許|本次核可|仅允许一次|僅允許一次|允许一次|允許一次|允许访问|允許存取|允许此网站|允許此網站|允许运行|允許運行|允许执行|允許執行|始终允许|始終允許|总是允许|總是允許|全部允许|全部允許|永久允许|永久允許|永遠允許|一直允许|一直允許|一律允许|一律允許|批准|核可|始终批准|始終核可|總是核可|确认|確認|接受|使用浏览器|使用瀏覽器|使用工具|运行|運行|执行|執行)[^，。！？]{0,18}|同意(?:并继续|並繼續)?|(?:确认|確認)(?:授权|授權|允许|允許|核可)|(?:继续|繼續)(?:执行|執行)|(?:allow|always\s+allow|allow\s+all|approve|always\s+approve|always\s+permit|always\s+trust|always\s+run|always\s+accept|authorize|grant|accept|confirm|use\s+browser|use\s+tool|run)(?:\s+[\w\s'-]{1,28})?)$/i;
        const WEAK_APPROVE_BTN_RE = /^(?:确认|確認|运行|運行|执行|執行|接受|confirm|run|accept)$/i;
        const STRONG_REJECT_BTN_RE = /^(?:(?:拒绝|拒絕|不允许|不允許|不批准|不核可|不同意|不使用)[^，。！？]{0,12}|(?:deny|decline|reject|don't allow|do not allow|don't use|do not use))$/i;
        const REJECT_BTN_RE = /^(?:(?:拒绝|拒絕|不允许|不允許|不批准|不核可|不同意|不使用|跳过|略過)[^，。！？]{0,12}|取消|暂不|暫不|以后再说|以後再說|(?:deny|decline|reject|don't allow|do not allow|don't use|do not use|skip|dismiss|block)|cancel|never)$/i;
        const getLbl = (b) => ((b.textContent || b.getAttribute('aria-label') || '') + '').replace(/\s+/g, ' ').trim();
        const isApproveLbl = (lbl) => ALWAYS_APPROVE_BTN_RE.test(lbl) || SINGLE_APPROVE_BTN_RE.test(lbl) || APPROVE_BTN_RE.test(lbl);
        const isBtnDisabled = (b) => Boolean(b.disabled) || b.getAttribute?.('aria-disabled') === 'true';
        const isDanger = (txt, isButtonLabel, isDialogScope) => {
          const s = String(txt || '');
          if (ACCOUNT_SAFETY_RE.test(s) || NETWORK_PRIVACY_RE.test(s)) return true;
          if (isButtonLabel && DESTRUCTIVE_BTN_RE.test(s)) return true;
          if (isDialogScope && MODAL_DESTRUCTIVE_RE.test(s)) return true;
          const allowAll = window.__museAutoApproveAllPermissions === true;
          if (!allowAll && !isButtonLabel && DESTRUCTIVE_CMD_RE.test(s)) return true;
          const extra = window.__museAutoApproveExtraDanger || '';
          return extra ? extra.split(/[,，\n]+/).map((w) => w.trim()).filter(Boolean).some((w) => s.toLowerCase().includes(w.toLowerCase())) : false;
        };
        const pickApproveBtn = (btns, hasStrongReject, isDialogScope) => {
          const valid = (b) => {
            const lbl = getLbl(b);
            if (!lbl || isDanger(lbl, true, isDialogScope)) return false;
            if (WEAK_APPROVE_BTN_RE.test(lbl) && !hasStrongReject) return false;
            return true;
          };
          const preferAlways = window.__museAutoApprovePreferAlways === true;
          if (preferAlways) {
            return btns.find((b) => ALWAYS_APPROVE_BTN_RE.test(getLbl(b)) && valid(b))
              || btns.find((b) => SINGLE_APPROVE_BTN_RE.test(getLbl(b)) && valid(b))
              || btns.find((b) => APPROVE_BTN_RE.test(getLbl(b)) && valid(b));
          }
          return btns.find((b) => SINGLE_APPROVE_BTN_RE.test(getLbl(b)) && valid(b))
            || btns.find((b) => APPROVE_BTN_RE.test(getLbl(b)) && valid(b));
        };
        const clickedAt = new WeakMap();
        const isNotHidden = (el) => {
          if (!el || !el.isConnected || el.hidden || el.getAttribute?.('aria-hidden') === 'true') return false;
          if (el.closest?.('[hidden], [aria-hidden="true"]')) return false;
          try {
            let cur = el;
            for (let i = 0; i < 24 && cur && cur !== document.documentElement; i++, cur = cur.parentElement) {
              const cs = getComputedStyle(cur);
              if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.05) return false;
              if (cs.maxHeight === '0px' && (cs.overflow === 'hidden' || cs.overflowY === 'hidden')) return false;
            }
          } catch (_) { return false; }
          const viewportVisible = !document.hidden && window.innerWidth >= 100 && window.innerHeight >= 100;
          if (viewportVisible && el.offsetParent === null && el.tagName !== 'BODY') {
            try {
              const r = el.getBoundingClientRect();
              if (r.width === 0 && r.height === 0) return false;
            } catch (_) { return false; }
          }
          return true;
        };
        const triggerRealClick = (btn) => {
          try { btn.focus?.({ preventScroll: true }); } catch (_) {}
          try {
            const r = btn.getBoundingClientRect?.();
            const cx = r && r.width > 0 ? Math.round(r.left + r.width / 2) : 1;
            const cy = r && r.height > 0 ? Math.round(r.top + r.height / 2) : 1;
            const base = { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy, button: 0 };
            if (typeof PointerEvent === 'function') {
              btn.dispatchEvent(new PointerEvent('pointerdown', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1 }));
            }
            btn.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 }));
            if (typeof PointerEvent === 'function') {
              btn.dispatchEvent(new PointerEvent('pointerup', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 0 }));
            }
            btn.dispatchEvent(new MouseEvent('mouseup', { ...base, buttons: 0 }));
          } catch (_) {}
          try {
            if (btn.isConnected && !isBtnDisabled(btn)) {
              if (typeof btn.click === 'function') btn.click();
              else btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
            }
          } catch (_) {}
        };
        const findApprovalTarget = () => {
          const scopes = document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog, [class*="permission" i], [class*="approval" i], [class*="confirm" i], [data-testid*="approval" i], [data-testid*="permission" i]');
          for (const box of scopes) {
            if (!isNotHidden(box)) continue;
            if (!document.hidden && window.innerWidth >= 100 && window.innerHeight >= 100) {
              const r = box.getBoundingClientRect();
              if (r.width < 80 || r.height < 32) continue;
            }
            const txt = (box.textContent || '').trim();
            if (!txt || txt.length > 4500 || !PROMPT_RE.test(txt) || isDanger(txt, false, true)) continue;
            const btns = Array.from(box.querySelectorAll('button, [role="button"]')).filter((b) => !isBtnDisabled(b) && isNotHidden(b));
            if (!btns.some((b) => REJECT_BTN_RE.test(getLbl(b)))) continue;
            const hasStrongRej = btns.some((b) => STRONG_REJECT_BTN_RE.test(getLbl(b)));
            const hit = pickApproveBtn(btns, hasStrongRej, true);
            if (hit) return hit;
          }
          // Inline approval cards & portal bars anywhere in document (newest first, skip chrome/code/composer)
          const allBtns = Array.from(document.querySelectorAll('button, [role="button"]'));
          const tailBtns = allBtns.length > 80 ? allBtns.slice(-80) : allBtns;
          for (let idx = tailBtns.length - 1; idx >= 0; idx--) {
            const ab = tailBtns[idx];
            if (isBtnDisabled(ab) || !isNotHidden(ab)) continue;
            if (ab.closest('header, nav, footer, pre, code, [contenteditable], form')) continue;
            const lbl = getLbl(ab);
            if (!lbl || lbl.length > 64 || !isApproveLbl(lbl)) continue;
            if (isDanger(lbl, true, false)) continue;
            let parent = ab.parentElement;
            for (let depth = 0; depth < 8 && parent && parent !== document.body; depth++) {
              const siblingBtns = Array.from(parent.querySelectorAll('button, [role="button"]')).filter((b) => !isBtnDisabled(b) && isNotHidden(b));
              if (siblingBtns.length <= 12 && siblingBtns.some((b) => REJECT_BTN_RE.test(getLbl(b)))) {
                const hasStrongRej = siblingBtns.some((b) => STRONG_REJECT_BTN_RE.test(getLbl(b)));
                const ctxTxt = (parent.textContent || '').trim();
                const isWeak = WEAK_APPROVE_BTN_RE.test(lbl);
                const inDialog = Boolean(parent.closest?.('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog, [class*="confirm" i], [class*="modal" i]'));
                const strictScope = inDialog || isWeak;
                if (ctxTxt.length > 0 && ctxTxt.length <= 4500 && PROMPT_RE.test(ctxTxt) && !isDanger(ctxTxt, false, strictScope)) {
                  const preferred = pickApproveBtn(siblingBtns, hasStrongRej, strictScope);
                  if (preferred) return preferred;
                }
              }
              parent = parent.parentElement;
            }
          }
          return null;
        };
        // Broader read-only detector for sidebar / OS alerts: detects BOTH dialogs AND inline chat approval cards,
        // including sensitive/dangerous confirmations and background-hidden WebViews.
        const hasPendingApproval = () => {
          if (findApprovalTarget()) return true;
          const scopes = document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog, [class*="permission" i], [class*="approval" i], [class*="confirm" i], [data-testid*="approval" i], [data-testid*="permission" i]');
          for (const box of scopes) {
            if (!isNotHidden(box)) continue;
            const txt = (box.textContent || '').trim();
            if (!txt || txt.length > 4500 || !PROMPT_RE.test(txt)) continue;
            const btns = Array.from(box.querySelectorAll('button, [role="button"]')).filter((b) => !isBtnDisabled(b) && isNotHidden(b));
            if (btns.some((b) => isApproveLbl(getLbl(b))) && btns.some((b) => REJECT_BTN_RE.test(getLbl(b)))) {
              return true;
            }
          }
          const allBtns = Array.from(document.querySelectorAll('button, [role="button"]'));
          const tailBtns = allBtns.length > 80 ? allBtns.slice(-80) : allBtns;
          const REVIEW_BANNER_BTN_RE = /^(?:审核|審核|去审核|去審核|查看审核|查看審核|review|review\s+now)$/i;
          const REVIEW_BANNER_CTX_RE = /(?:任务需要审核|任務需要審核|项任务需要审核|項任務需要審核|需要审核|需要審核|needs\s+review|requires\s+review|task(?:s)?\s+need(?:s)?\s+review)/i;
          for (let idx = tailBtns.length - 1; idx >= 0; idx--) {
            const ab = tailBtns[idx];
            if (isBtnDisabled(ab) || !isNotHidden(ab) || ab.closest('header, nav, footer, pre, code, [contenteditable], form')) continue;
            const lbl = getLbl(ab);
            if (!lbl || lbl.length > 64) continue;
            if (REVIEW_BANNER_BTN_RE.test(lbl)) {
              const bParent = ab.parentElement?.parentElement || ab.parentElement;
              const bTxt = (bParent?.textContent || '').trim();
              if (bTxt.length > 0 && bTxt.length <= 400 && REVIEW_BANNER_CTX_RE.test(bTxt)) {
                return true;
              }
            }
            if (!isApproveLbl(lbl)) continue;
            let parent = ab.parentElement;
            for (let depth = 0; depth < 8 && parent && parent !== document.body; depth++) {
              const siblingBtns = Array.from(parent.querySelectorAll('button, [role="button"]')).filter((b) => !isBtnDisabled(b) && isNotHidden(b));
              if (siblingBtns.length <= 12 && siblingBtns.some((b) => REJECT_BTN_RE.test(getLbl(b)))) {
                const ctxTxt = (parent.textContent || '').trim();
                if (ctxTxt.length > 0 && ctxTxt.length <= 4500 && PROMPT_RE.test(ctxTxt)) {
                  return true;
                }
              }
              parent = parent.parentElement;
            }
          }
          return false;
        };
        const findAlwaysCheckbox = (btn) => {
          let p = btn && btn.parentElement;
          for (let d = 0; d < 6 && p && p !== document.body; d++, p = p.parentElement) {
            const cbs = Array.from(p.querySelectorAll('input[type="checkbox"], [role="checkbox"]'));
            if (cbs.length === 0 || cbs.length > 4) continue;
            for (const cb of cbs) {
              if (isBtnDisabled(cb) || !isNotHidden(cb)) continue;
              const isChecked = cb.tagName === 'INPUT' ? Boolean(cb.checked) : cb.getAttribute('aria-checked') === 'true';
              if (isChecked) continue;
              let labelEl = cb.closest('label');
              if (!labelEl && cb.id) { try { labelEl = document.querySelector(`label[for="${(typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(cb.id) : cb.id.replace(/["\\]/g, '\\$&')}"]`); } catch (_) {} }
              labelEl = labelEl || cb.parentElement;
              const cbTxt = ((labelEl && labelEl.textContent) || cb.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
              if (cbTxt && cbTxt.length <= 80 && ALWAYS_CHECKBOX_RE.test(cbTxt) && !isDanger(cbTxt, true, false)) {
                return cb;
              }
            }
          }
          return null;
        };
        window.__museFindAuthPrompt = findApprovalTarget;
        window.__museHasPendingApproval = hasPendingApproval;
        window.__museAutoApproveCount = Number(window.__museAutoApproveCount || 0);
        window.__museScanAutoApprove = () => {
          if (window.__museAutoApprove !== true) return false;
          const btn = findApprovalTarget();
          if (!btn) return false;
          const cd = Math.max(1200, Number(window.__museAutoApproveCooldownMs) || 3000);
          const prev = clickedAt.get(btn) || 0;
          if (Date.now() - prev < cd) return false;
          clickedAt.set(btn, Date.now());
          if (window.__museAutoApprovePreferAlways === true && !ALWAYS_APPROVE_BTN_RE.test(getLbl(btn))) {
            const alwaysCb = findAlwaysCheckbox(btn);
            if (alwaysCb) triggerRealClick(alwaysCb);
          }
          triggerRealClick(btn);
          window.__museAutoApproveCount = (window.__museAutoApproveCount || 0) + 1;
          return true;
        };
        // Fast MutationObserver (attaches reliably even at document_start; ignores pure text-node streaming mutations)
        let __approveMutTimer = null;
        let __approveObsAttached = false;
        const attachApproveObs = () => {
          if (__approveObsAttached || !document.documentElement) return;
          __approveObsAttached = true;
          try {
            const obs = new MutationObserver((mutations) => {
              if (window.__museAutoApprove !== true || __approveMutTimer) return;
              const hasElem = mutations.some((m) => {
                for (let i = 0; i < m.addedNodes.length; i++) {
                  if (m.addedNodes[i].nodeType === 1) return true;
                }
                return false;
              });
              if (!hasElem) return;
              __approveMutTimer = setTimeout(() => {
                __approveMutTimer = null;
                try { if (window.__museAutoApprove === true) window.__museScanAutoApprove(); } catch (_) {}
              }, 250);
            });
            obs.observe(document.documentElement, { childList: true, subtree: true });
          } catch (_) {}
        };
        attachApproveObs();
        if (!__approveObsAttached) {
          document.addEventListener('readystatechange', attachApproveObs);
          document.addEventListener('DOMContentLoaded', attachApproveObs, { once: true });
        }
        setInterval(() => { try { if (window.__museAutoApprove === true) window.__museScanAutoApprove(); } catch (_) {} }, 1200);

        // Text-selection floating quote reply button inside Muse single chat
        (() => {
          if (window.__museQuotePopInstalled) return;
          window.__museQuotePopInstalled = true;
          let __qText = '';
          let __qTimer = null;
          const ensureQuotePop = () => {
            let btn = document.getElementById('__muse_quote_pop__');
            if (btn) return btn;
            btn = document.createElement('button');
            btn.id = '__muse_quote_pop__';
            btn.type = 'button';
            btn.textContent = '↩ 引用回复';
            Object.assign(btn.style, {
              position: 'fixed', zIndex: '2147483645', display: 'none', alignItems: 'center', gap: '4px',
              padding: '6px 12px', borderRadius: '999px', border: '1px solid rgba(255,255,255,0.16)',
              background: 'rgba(20, 23, 31, 0.94)', color: '#ffffff', fontSize: '12.5px', fontWeight: '500',
              lineHeight: '1.2', cursor: 'pointer', boxShadow: '0 8px 24px rgba(0,0,0,0.28)',
              userSelect: 'none', WebkitUserSelect: 'none', transform: 'translateX(-50%)',
              fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
            });
            btn.addEventListener('mousedown', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
            });
            btn.addEventListener('click', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              const text = __qText;
              hideQuotePop();
              if (text) insertQuotedText(text);
            });
            document.documentElement.appendChild(btn);
            return btn;
          };
          const hideQuotePop = () => {
            if (__qTimer) { clearTimeout(__qTimer); __qTimer = null; }
            __qText = '';
            const btn = document.getElementById('__muse_quote_pop__');
            if (btn && btn.style.display !== 'none') btn.style.display = 'none';
          };
          const isInsideEditable = (node) => {
            let cur = node && node.nodeType === 1 ? node : node?.parentElement;
            while (cur) {
              if (cur.id === '__muse_quote_pop__' || cur.id === '__muse_quote_chip__' || cur.id === '__muse_slash_palette__') return true;
              const tag = (cur.tagName || '').toUpperCase();
              if (tag === 'INPUT' || tag === 'TEXTAREA') return true;
              if (cur.getAttribute?.('contenteditable') === 'true' || cur.getAttribute?.('role') === 'textbox') return true;
              cur = cur.parentElement;
            }
            return false;
          };
          const findComposer = () => {
            const cands = Array.from(document.querySelectorAll('textarea:not([disabled]):not([readonly]), [contenteditable="true"][role="textbox"], [contenteditable="true"]'));
            let best = null;
            let bestScore = -1;
            for (const el of cands) {
              if (el.closest?.('#__muse_quote_pop__, #__muse_quote_chip__, #__muse_slash_palette__')) continue;
              const r = el.getBoundingClientRect();
              if (r.width < 80 || r.height < 18 || r.bottom <= 0 || r.top >= window.innerHeight) continue;
              const score = r.top * 2 + r.width;
              if (score > bestScore) { bestScore = score; best = el; }
            }
            return best;
          };
          let __pendingQuote = '';
          let __quoteHref = '';
          let __quoteResending = false;
          let __quoteRepositionTimer = null;
          const clearPendingQuote = () => {
            __pendingQuote = '';
            __quoteHref = '';
            if (__quoteRepositionTimer) { clearInterval(__quoteRepositionTimer); __quoteRepositionTimer = null; }
            const chip = document.getElementById('__muse_quote_chip__');
            if (chip) {
              chip.style.opacity = '0';
              chip.style.transform = 'translateY(6px) scale(0.98)';
              setTimeout(() => { if (!__pendingQuote && chip.parentNode) chip.remove(); }, 180);
            }
          };
          const positionQuoteChip = (chip) => {
            if (!chip || !__pendingQuote) return;
            if (__quoteHref && location.href !== __quoteHref) { clearPendingQuote(); return; }
            const composer = findComposer();
            if (!composer) { clearPendingQuote(); return; }
            const anchor = composer.closest('form') || composer.parentElement?.parentElement || composer;
            const r = anchor.getBoundingClientRect();
            const width = Math.max(240, Math.min(720, r.width > 120 ? r.width : window.innerWidth - 48));
            const left = Math.max(12, Math.min(window.innerWidth - width - 12, r.left + (r.width - width) / 2));
            const bottom = Math.max(12, window.innerHeight - r.top + 8);
            chip.style.left = Math.round(left) + 'px';
            chip.style.bottom = Math.round(bottom) + 'px';
            chip.style.width = Math.round(width) + 'px';
          };
          const renderQuoteChip = (text) => {
            let chip = document.getElementById('__muse_quote_chip__');
            const isDark = document.documentElement.classList.contains('dark')
              || (document.documentElement.getAttribute('data-theme') || '').toLowerCase() === 'dark'
              || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
            const lang = (document.documentElement.lang || navigator.language || '').toLowerCase();
            if (!chip) {
              chip = document.createElement('div');
              chip.id = '__muse_quote_chip__';
              chip.style.cssText = 'position:fixed;z-index:2147483645;border-radius:12px;padding:8px 10px 8px 12px;display:flex;align-items:flex-start;gap:10px;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 8px 26px rgba(15,23,42,0.14);opacity:0;transform:translateY(6px) scale(0.98);transition:opacity 180ms cubic-bezier(0.23,1,0.32,1),transform 180ms cubic-bezier(0.23,1,0.32,1);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;pointer-events:auto;';
              const bar = document.createElement('div');
              bar.style.cssText = 'width:3px;align-self:stretch;border-radius:99px;background:#3b82f6;flex-shrink:0;';
              const body = document.createElement('div');
              body.style.cssText = 'flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;';
              const title = document.createElement('div');
              title.className = '__mq_title';
              title.style.cssText = 'font-size:11px;font-weight:600;color:#3b82f6;line-height:1.3;';
              const snip = document.createElement('div');
              snip.className = '__mq_snip';
              snip.style.cssText = 'font-size:12px;line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;';
              body.appendChild(title);
              body.appendChild(snip);
              const closeBtn = document.createElement('button');
              closeBtn.type = 'button';
              closeBtn.textContent = '×';
              closeBtn.setAttribute('aria-label', 'Cancel quote');
              closeBtn.style.cssText = 'border:none;background:transparent;color:inherit;width:22px;height:22px;border-radius:6px;cursor:pointer;font-size:16px;line-height:1;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;opacity:0.72;';
              closeBtn.addEventListener('mousedown', (ev) => ev.preventDefault());
              closeBtn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); clearPendingQuote(); });
              chip.appendChild(bar);
              chip.appendChild(body);
              chip.appendChild(closeBtn);
              document.documentElement.appendChild(chip);
            }
            chip.style.background = isDark ? 'rgba(26,30,40,0.92)' : 'rgba(255,255,255,0.94)';
            chip.style.border = isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid rgba(15,23,42,0.12)';
            chip.style.color = isDark ? '#e5e7eb' : '#1f2937';
            const titleEl = chip.querySelector('.__mq_title');
            const snipEl = chip.querySelector('.__mq_snip');
            if (titleEl) titleEl.textContent = lang.startsWith('en') ? '↩ Replying to' : '↩ 引用回复';
            if (snipEl) snipEl.textContent = text;
            positionQuoteChip(chip);
            if (!__quoteRepositionTimer) {
              __quoteRepositionTimer = setInterval(() => {
                const c = document.getElementById('__muse_quote_chip__');
                if (c && __pendingQuote) positionQuoteChip(c);
                else if (__quoteRepositionTimer) { clearInterval(__quoteRepositionTimer); __quoteRepositionTimer = null; }
              }, 350);
            }
            requestAnimationFrame(() => {
              if (chip && __pendingQuote) {
                chip.style.opacity = '1';
                chip.style.transform = 'translateY(0) scale(1)';
              }
            });
          };
          const findQuoteSendBtn = (composer) => {
            const scope = composer ? (composer.closest('form') || composer.parentElement?.parentElement || document) : document;
            const btns = Array.from(scope.querySelectorAll('button, [role="button"]')).filter((b) => {
              if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
              if (b.closest?.('#__muse_quote_chip__, #__muse_quote_pop__')) return false;
              const lbl = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.getAttribute('data-testid') || '') + ' ' + (b.textContent || '')).toLowerCase();
              if (/stop|停止|attach|upload|voice|mic|record|menu|model|search|think|上传|附件|语音|模型|搜索|思考/.test(lbl)) return false;
              return b.type === 'submit' || /\b(?:send|submit)\b|发送|提交/.test(lbl);
            });
            return btns[btns.length - 1] || null;
          };
          const commitQuoteIntoComposer = (composer) => {
            if (!__pendingQuote || !composer) return false;
            if (__quoteHref && location.href !== __quoteHref) { clearPendingQuote(); return false; }
            const quoteBlock = __pendingQuote.split('\n').map((l) => '> ' + l).join('\n') + '\n\n';
            clearPendingQuote();
            if (composer.tagName === 'TEXTAREA') {
              const cur = composer.value || '';
              if (cur.trim().startsWith('> ')) return false;
              const nextVal = quoteBlock + cur;
              const desc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
              if (desc && desc.set) desc.set.call(composer, nextVal); else composer.value = nextVal;
              composer.dispatchEvent(new Event('input', { bubbles: true }));
              return true;
            } else {
              const cur = (composer.innerText || composer.textContent || '');
              if (cur.trim().startsWith('> ')) return false;
              let applied = false;
              try {
                composer.focus({ preventScroll: true });
                const startRange = document.createRange();
                startRange.setStart(composer, 0);
                startRange.collapse(true);
                const sel = window.getSelection();
                if (sel) { sel.removeAllRanges(); sel.addRange(startRange); }
                applied = document.execCommand('insertText', false, quoteBlock);
              } catch (_) {}
              if (!applied) {
                composer.textContent = quoteBlock + cur;
                composer.dispatchEvent(new Event('input', { bubbles: true }));
              }
              return true;
            }
          };
          const insertQuotedText = (raw) => {
            const cleaned = String(raw || '').replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
            if (!cleaned) return;
            const clipped = cleaned.length > 500 ? cleaned.slice(0, 500) + '…' : cleaned;
            __pendingQuote = clipped;
            __quoteHref = location.href;
            try { window.getSelection()?.removeAllRanges(); } catch (_) {}
            renderQuoteChip(clipped);
            const composer = findComposer();
            if (composer) composer.focus({ preventScroll: true });
          };
          window.addEventListener('resize', () => {
            const chip = document.getElementById('__muse_quote_chip__');
            if (chip && __pendingQuote) positionQuoteChip(chip);
          });
          window.addEventListener('popstate', clearPendingQuote);
          window.addEventListener('hashchange', clearPendingQuote);
          document.addEventListener('keydown', (ev) => {
            if (!__pendingQuote || __quoteResending) return;
            if (ev.key === 'Escape') { clearPendingQuote(); return; }
            if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229 && !ev.metaKey && !ev.ctrlKey) {
              const composer = findComposer();
              if (composer && (ev.target === composer || composer.contains(ev.target))) {
                ev.preventDefault();
                ev.stopPropagation();
                if (commitQuoteIntoComposer(composer)) {
                  __quoteResending = true;
                  setTimeout(() => {
                    try {
                      const sendBtn = findQuoteSendBtn(composer);
                      if (sendBtn) {
                        sendBtn.click();
                      } else {
                        composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
                      }
                    } finally {
                      setTimeout(() => { __quoteResending = false; }, 100);
                    }
                  }, 45);
                }
              }
            }
          }, true);
          document.addEventListener('click', (ev) => {
            if (!__pendingQuote || __quoteResending) return;
            const btn = ev.target && ev.target.closest?.('button, [role="button"]');
            if (!btn || btn.closest?.('#__muse_quote_chip__, #__muse_quote_pop__')) return;
            const composer = findComposer();
            if (!composer) return;
            const sendBtn = findQuoteSendBtn(composer);
            if (sendBtn && btn === sendBtn) {
              ev.preventDefault();
              ev.stopPropagation();
              if (commitQuoteIntoComposer(composer)) {
                __quoteResending = true;
                setTimeout(() => {
                  try { (findQuoteSendBtn(composer) || sendBtn).click(); } finally {
                    setTimeout(() => { __quoteResending = false; }, 100);
                  }
                }, 45);
              }
            }
          }, true);
          const updateQuotePop = () => {
            try {
              const sel = window.getSelection();
              if (!sel || sel.isCollapsed || sel.rangeCount === 0) { hideQuotePop(); return; }
              if (isInsideEditable(sel.anchorNode) || isInsideEditable(sel.focusNode)) { hideQuotePop(); return; }
              const text = (sel.toString() || '').trim();
              if (text.length < 2 || text.length > 2000) { hideQuotePop(); return; }
              const rect = sel.getRangeAt(0).getBoundingClientRect();
              if (!rect || (rect.width < 2 && rect.height < 2)) { hideQuotePop(); return; }
              __qText = text;
              const btn = ensureQuotePop();
              const lang = (document.documentElement.lang || navigator.language || '').toLowerCase();
              btn.textContent = lang.startsWith('en') ? '↩ Quote' : '↩ 引用回复';
              const cx = Math.max(64, Math.min(window.innerWidth - 64, rect.left + rect.width / 2));
              const top = Math.max(8, rect.top > 48 ? (rect.top - 38) : Math.min(window.innerHeight - 44, rect.bottom + 8));
              btn.style.left = Math.round(cx) + 'px';
              btn.style.top = Math.round(top) + 'px';
              btn.style.display = 'inline-flex';
            } catch (_) {
              hideQuotePop();
            }
          };
          const scheduleQuotePop = () => {
            if (__qTimer) clearTimeout(__qTimer);
            __qTimer = setTimeout(() => { __qTimer = null; updateQuotePop(); }, 60);
          };
          document.addEventListener('mouseup', (ev) => {
            if (ev.target && ev.target.closest?.('#__muse_quote_pop__')) return;
            scheduleQuotePop();
          });
          document.addEventListener('keyup', (ev) => {
            if (ev.key === 'Escape') { hideQuotePop(); return; }
            if (ev.shiftKey) scheduleQuotePop();
          });
          document.addEventListener('mousedown', (ev) => {
            if (ev.target && ev.target.closest?.('#__muse_quote_pop__')) return;
            hideQuotePop();
          });
          document.addEventListener('scroll', hideQuotePop, true);
          document.addEventListener('selectionchange', () => {
            try {
              const sel = window.getSelection();
              if (!sel || sel.isCollapsed) hideQuotePop();
            } catch (_) {}
          });
        })();

        // Reading-history scroll guard: suppresses Muse web's unsolicited scroll-to-bottom yanks while user is reading older messages
        (() => {
          if (window.__museScrollGuardInstalled) return;
          window.__museScrollGuardInstalled = true;
          let userReadingHistory = false;
          let lockedScroller = null;
          let prevLockedDist = null;
          let lastLockedScrollHeight = 0;
          let lockedGrowObserver = null;
          let draggingScrollbar = false;
          let lastUserScrollInputTs = 0;
          let lastUserDownScrollTs = 0;
          let lastUserScrollbarTs = 0;
          let lastUserNavClickTs = 0;
          let lastTouchY = null;
          let lastPath = location.pathname + location.search;

          const scrollTopDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
          const origGetScrollTop = scrollTopDesc && typeof scrollTopDesc.get === 'function' ? scrollTopDesc.get : null;
          const origSetScrollTop = scrollTopDesc && typeof scrollTopDesc.set === 'function' ? scrollTopDesc.set : null;
          const getScrollTop = (el) => {
            try { return origGetScrollTop ? origGetScrollTop.call(el) : (el.scrollTop || 0); } catch (_) { return 0; }
          };
          const isColRev = (el) => {
            try { return getComputedStyle(el).flexDirection === 'column-reverse'; } catch (_) { return false; }
          };
          const isMainFeedScroller = (el) => {
            if (!el || el.nodeType !== 1 || !el.isConnected) return false;
            if (el === document.body || el === document.documentElement) return false;
            if (el.closest && el.closest('nav, aside, header, footer, form, pre, code, [role="dialog"], [role="menu"], [contenteditable]')) return false;
            const ch = el.clientHeight || 0;
            const sh = el.scrollHeight || 0;
            if (ch < 200 || sh <= ch + 40) return false;
            try {
              const r = el.getBoundingClientRect();
              if (r.width < 240) return false;
              const st = getComputedStyle(el);
              return /(auto|scroll|overlay)/.test(st.overflowY || st.overflow || '');
            } catch (_) {
              return false;
            }
          };
          const distFromBottom = (el) => {
            const st = getScrollTop(el);
            if (st < 0 || isColRev(el)) return Math.abs(st);
            return Math.max(0, (el.scrollHeight || 0) - st - (el.clientHeight || 0));
          };
          const findFeedFromTarget = (node) => {
            let cur = node && node.nodeType === 1 ? node : node?.parentElement;
            let best = null;
            for (let d = 0; cur && d < 24; d++, cur = cur.parentElement) {
              if (isMainFeedScroller(cur)) best = cur;
            }
            return best;
          };
          const stopLockedGrowObserver = () => {
            if (lockedGrowObserver) {
              try { lockedGrowObserver.disconnect(); } catch (_) {}
              lockedGrowObserver = null;
            }
          };
          const lockFeed = (sc) => {
            userReadingHistory = true;
            if (lockedScroller !== sc || !lockedGrowObserver) {
              stopLockedGrowObserver();
              lockedScroller = sc;
              lastLockedScrollHeight = sc.scrollHeight || 0;
              if (typeof MutationObserver === 'function') {
                lockedGrowObserver = new MutationObserver(() => {
                  if (!userReadingHistory || !lockedScroller || !lockedScroller.isConnected) return;
                  const nextSh = lockedScroller.scrollHeight || 0;
                  const dh = nextSh - lastLockedScrollHeight;
                  lastLockedScrollHeight = nextSh;
                  // In column-reverse feeds, new streaming tokens grow from the bottom and push
                  // older messages upward unless scrollTop shifts negatively by dh.
                  if (dh > 0 && dh < 800 && !draggingScrollbar && isColRev(lockedScroller)) {
                    const cur = getScrollTop(lockedScroller);
                    if (cur < -20 && origSetScrollTop) {
                      try { origSetScrollTop.call(lockedScroller, cur - dh); } catch (_) {}
                    }
                  }
                });
                try { lockedGrowObserver.observe(sc, { childList: true, subtree: true, characterData: true }); } catch (_) {}
              }
            } else {
              lastLockedScrollHeight = sc.scrollHeight || 0;
            }
            prevLockedDist = distFromBottom(sc);
          };
          const unlockFeed = () => {
            userReadingHistory = false;
            prevLockedDist = null;
            stopLockedGrowObserver();
          };
          const resetIfRouteChanged = () => {
            const curPath = location.pathname + location.search;
            if (curPath !== lastPath) {
              lastPath = curPath;
              userReadingHistory = false;
              lockedScroller = null;
              prevLockedDist = null;
              lastLockedScrollHeight = 0;
              stopLockedGrowObserver();
              draggingScrollbar = false;
            }
          };

          document.addEventListener('wheel', (ev) => {
            resetIfRouteChanged();
            if (ev.ctrlKey || Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return;
            const now = Date.now();
            lastUserScrollInputTs = now;
            const sc = findFeedFromTarget(ev.target);
            if (!sc) return;
            if (ev.deltaY < -0.5) {
              lockFeed(sc);
            } else if (ev.deltaY > 0.5) {
              lastUserDownScrollTs = now;
              if (distFromBottom(sc) <= 24) unlockFeed();
            }
          }, { capture: true, passive: true });

          document.addEventListener('touchstart', (ev) => {
            lastTouchY = ev.touches && ev.touches.length === 1 ? ev.touches[0].clientY : null;
          }, { capture: true, passive: true });

          document.addEventListener('touchmove', (ev) => {
            if (!ev.touches || ev.touches.length !== 1) {
              lastTouchY = null;
              return;
            }
            const now = Date.now();
            lastUserScrollInputTs = now;
            const sc = findFeedFromTarget(ev.target);
            if (sc && lastTouchY !== null) {
              const dy = ev.touches[0].clientY - lastTouchY;
              lastTouchY = ev.touches[0].clientY;
              if (dy > 2) {
                lockFeed(sc);
              } else if (dy < -2) {
                lastUserDownScrollTs = now;
                if (distFromBottom(sc) <= 24) unlockFeed();
              }
            }
          }, { capture: true, passive: true });

          const clearTouch = () => { lastTouchY = null; };
          document.addEventListener('touchend', clearTouch, { capture: true, passive: true });
          document.addEventListener('touchcancel', clearTouch, { capture: true, passive: true });

          document.addEventListener('pointerdown', (ev) => {
            const now = Date.now();
            lastUserScrollInputTs = now;
            if (isMainFeedScroller(ev.target)) {
              draggingScrollbar = true;
              lastUserScrollbarTs = now;
            }
            const btn = ev.target && ev.target.closest ? ev.target.closest('button, [role="button"], a[href]') : null;
            if (btn) {
              const lbl = ((btn.getAttribute('aria-label') || '') + ' ' + (btn.getAttribute('title') || '') + ' ' + (btn.textContent || '')).toLowerCase();
              const isExplicitNav = /send|submit|bottom|latest|发送|提交|回到底部|最新|보내기|전송/.test(lbl);
              const insideLockedFeed = Boolean(lockedScroller && lockedScroller.isConnected && lockedScroller.contains(btn));
              if (isExplicitNav) {
                lastUserNavClickTs = now;
                unlockFeed();
              } else if (!insideLockedFeed) {
                lastUserNavClickTs = now;
              }
            }
          }, { capture: true, passive: true });

          const endScrollbarDrag = () => {
            if (draggingScrollbar) {
              draggingScrollbar = false;
              lastUserScrollbarTs = Date.now();
            }
          };
          window.addEventListener('pointerup', endScrollbarDrag, { capture: true, passive: true });
          window.addEventListener('pointercancel', endScrollbarDrag, { capture: true, passive: true });
          window.addEventListener('blur', endScrollbarDrag, { passive: true });

          document.addEventListener('keydown', (ev) => {
            const t = ev.target;
            const inInput = Boolean(t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable));
            if (inInput && ev.key === 'Enter' && !ev.shiftKey) {
              unlockFeed();
              return;
            }
            if (!inInput) {
              const now = Date.now();
              if (ev.key === 'PageUp' || ev.key === 'ArrowUp' || ev.key === 'Home') {
                lastUserScrollInputTs = now;
                const sc = lockedScroller && lockedScroller.isConnected ? lockedScroller : findFeedFromTarget(document.activeElement);
                if (sc) lockFeed(sc);
              } else if (ev.key === 'PageDown' || ev.key === 'ArrowDown' || ev.key === 'End') {
                lastUserScrollInputTs = now;
                lastUserDownScrollTs = now;
              }
            }
          }, { capture: true, passive: true });

          document.addEventListener('scroll', (ev) => {
            resetIfRouteChanged();
            const sc = ev.target;
            if (!isMainFeedScroller(sc)) return;
            const d = distFromBottom(sc);
            const now = Date.now();
            if (draggingScrollbar) lastUserScrollbarTs = now;
            if (userReadingHistory && sc === lockedScroller) {
              if (prevLockedDist !== null && d < prevLockedDist - 1 && now - lastUserDownScrollTs < 450) {
                lastUserDownScrollTs = now;
              }
              prevLockedDist = d;
              if (d <= 20 && (draggingScrollbar || now - lastUserDownScrollTs < 650 || now - lastUserScrollbarTs < 650 || now - lastUserNavClickTs < 450)) {
                unlockFeed();
              }
            } else if (!userReadingHistory) {
              if (d > 60 && (draggingScrollbar || now - lastUserScrollInputTs < 600)) {
                lockFeed(sc);
              }
            }
          }, { capture: true, passive: true });

          const shouldBlockProgrammaticScroll = (targetEl, isDownward, allowDescendant) => {
            resetIfRouteChanged();
            if (!userReadingHistory) return false;
            if (Date.now() - lastUserNavClickTs < 300) return false;
            if (!lockedScroller || !lockedScroller.isConnected) {
              unlockFeed();
              lockedScroller = null;
              return false;
            }
            if (!isDownward) return false;
            if (targetEl === lockedScroller) return true;
            return Boolean(allowDescendant && targetEl instanceof Node && lockedScroller.contains(targetEl));
          };

          const isJumpToBottom = (el, targetTop) => {
            if (!Number.isFinite(targetTop)) return false;
            const cur = getScrollTop(el);
            if (targetTop <= cur + 8) return false;
            if (cur < 0 || isColRev(el)) return targetTop >= -140;
            const maxTop = Math.max(0, (el.scrollHeight || 0) - (el.clientHeight || 0));
            return maxTop - targetTop <= 140;
          };

          if (origGetScrollTop && origSetScrollTop) {
            try {
              Object.defineProperty(Element.prototype, 'scrollTop', {
                configurable: true,
                enumerable: scrollTopDesc.enumerable,
                get() {
                  return origGetScrollTop.call(this);
                },
                set(val) {
                  const num = Number(val);
                  if (shouldBlockProgrammaticScroll(this, isJumpToBottom(this, num), false)) return;
                  origSetScrollTop.call(this, val);
                }
              });
            } catch (_) {}
          }

          const origScrollIntoView = Element.prototype.scrollIntoView;
          if (typeof origScrollIntoView === 'function') {
            Element.prototype.scrollIntoView = function(...args) {
              if (shouldBlockProgrammaticScroll(this, true, true)) return;
              return origScrollIntoView.apply(this, args);
            };
          }

          const wrapScrollTo = (origFn) => function(...args) {
            let targetTop = null;
            if (args.length >= 2 && typeof args[1] === 'number') targetTop = args[1];
            else if (args[0] && typeof args[0] === 'object' && typeof args[0].top === 'number') targetTop = args[0].top;
            if (shouldBlockProgrammaticScroll(this, targetTop !== null && isJumpToBottom(this, targetTop), false)) return;
            return origFn.apply(this, args);
          };
          if (typeof Element.prototype.scrollTo === 'function') {
            Element.prototype.scrollTo = wrapScrollTo(Element.prototype.scrollTo);
          }
          if (typeof Element.prototype.scroll === 'function') {
            Element.prototype.scroll = wrapScrollTo(Element.prototype.scroll);
          }

          const origScrollBy = Element.prototype.scrollBy;
          if (typeof origScrollBy === 'function') {
            Element.prototype.scrollBy = function(...args) {
              let dy = 0;
              if (args.length >= 2 && typeof args[1] === 'number') dy = args[1];
              else if (args[0] && typeof args[0] === 'object' && typeof args[0].top === 'number') dy = args[0].top;
              if (shouldBlockProgrammaticScroll(this, dy > 8 && isJumpToBottom(this, getScrollTop(this) + dy), false)) return;
              return origScrollBy.apply(this, args);
            };
          }
        })();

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
            const val = (el.tagName === 'TEXTAREA' ? el.value : (el.textContent || '')).trimStart();
            if (!val || val.charCodeAt(0) !== 47) {
              const existing = document.getElementById('__muse_slash_palette__');
              if (existing && existing.style.display !== 'none') existing.style.display = 'none';
              return;
            }
            const m = val.match(/^\/([a-zA-Z0-9\u4e00-\u9fa5_-]{0,24})(?:\s+([\s\S]*))?$/);
            const box = ensurePalette();
            if (!m) { if (box.style.display !== 'none') box.style.display = 'none'; return; }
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

      // Main-frame receiver for child Space iframes (works for cross-origin, sandboxed & nested iframes)
      if (!window.__museChildSpaceListenerInstalled) {
        window.__museChildSpaceListenerInstalled = true;
        window.__museChildSpaces = {};
        window.__museLatestChildSpace = null;
        window.__museClearChildSpaces = () => {
          window.__museChildSpaces = {};
          window.__museLatestChildSpace = null;
        };
        window.addEventListener('message', (ev) => {
          try {
            const d = ev && ev.data;
            if (!d || typeof d !== 'object' || d.type !== '__muse_space_child_payload__') return;
            let slot = typeof d.slot === 'number' && d.slot >= 0 ? d.slot : -1;
            if (slot < 0 && ev.source) {
              const frames = Array.from(document.querySelectorAll('iframe'));
              for (let i = 0; i < frames.length; i++) {
                try {
                  if (frames[i].contentWindow === ev.source) {
                    const attr = frames[i].getAttribute('data-muse-frame-slot');
                    slot = attr !== null && attr !== '' ? Number(attr) : i;
                    break;
                  }
                } catch (_) {}
              }
            }
            const entry = {
              slot,
              url: String(d.url || ''),
              baseUrl: String(d.baseUrl || d.url || ''),
              title: String(d.title || ''),
              html: String(d.html || ''),
              css: String(d.css || ''),
              links: Array.isArray(d.links) ? d.links.slice(0, 12) : [],
              htmlClass: String(d.htmlClass || ''),
              htmlTheme: String(d.htmlTheme || ''),
              htmlStyle: String(d.htmlStyle || ''),
              bodyBg: String(d.bodyBg || ''),
              bodyColor: String(d.bodyColor || ''),
              visibleTextLen: Number(d.visibleTextLen || d.textLen || 0),
              hasVisual: Boolean(d.hasVisual),
              summaryText: String(d.summaryText || ''),
              height: Number(d.height || 0),
              ts: Number(d.ts || Date.now()),
            };
            const key = slot >= 0 ? ('slot_' + slot) : ('url_' + (entry.url || 'child'));
            window.__museChildSpaces[key] = entry;
            if (entry.visibleTextLen >= 6 || entry.html.length >= 160) {
              window.__museLatestChildSpace = entry;
            }
          } catch (_) {}
        });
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
      let _bodyTextCache = null;
      const getBodyText = () => {
        if (_bodyTextCache === null) _bodyTextCache = (document.body && document.body.innerText) || '';
        return _bodyTextCache;
      };

      if (isMetaCenter) {
        const bodyText = getBodyText();
        if (/Log in to Meta|登录\s*Meta|Create a Meta account|创建\s*Meta\s*账户|Sign up for Meta/i.test(bodyText)) {
          return mk({ loggedOut: true });
        }
        push(bodyText);
        const valid = [...new Set(cands.map((c) => c.toLowerCase()))].filter((c) => !bad.test(c) && !c.endsWith('@example.com') && !c.endsWith('@sentry.io'));
        return mk({ email: valid.find((e) => !prov.test(e)) || valid[0] || '', emailAuthoritative: true });
      }
      if (!isMuse) return mk({});

      const hasComposer = Array.from(document.querySelectorAll('textarea, [contenteditable="true"]')).some((el) => {
        if (el.disabled) return false;
        try { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return false; } catch (_) {}
        return el.getBoundingClientRect().width > 120 || document.hidden;
      });
      const hasAppChrome = !!(document.querySelector('[data-hatch-avatar-host], [data-hatch-media-owner="avatar-layer"], nav a[href*="/settings"], a[href*="/spaces"], button[aria-label*="New chat" i], button[aria-label*="新对话"]'));
      if (/^\/(login|signin|signup|auth)\b/.test(path)) return mk({ loggedOut: true });
      const isSettingsPath = /^\/(settings|profile|account)\b/.test(path);
      const hasLoginForm = !!document.querySelector('input[type="email"], input[name="email"], input[autocomplete="email"], input[autocomplete="username"], input[autocomplete="one-time-code"]');
      if (!hasComposer && !hasAppChrome && !isSettingsPath && hasLoginForm) {
        const bt = getBodyText();
        if (bt.length < 4000 && /登录或创建账户|Log in or create an account|Log in to Muse|Log in or sign up|Continue with email|Continue with Meta/i.test(bt)) {
          return mk({ loggedOut: true });
        }
      }
      if (/^\/blocked\b/.test(path)) return mk({ pageError: '账号需安全验证或受限，请在右侧页面处理' });

      const isDegradedSettings = isSettingsPath && (() => {
        const bodyText = getBodyText();
        return /(?:Meta\s*账户|Meta\s*Account)/i.test(bodyText) &&
          /(?:帮助与支持|Help\s*&\s*support)/i.test(bodyText) &&
          /(?:^|\n)\s*(?:退出|Log out)\s*(?:\n|$)/i.test(bodyText) &&
          !/订阅|使用量|用量|Subscription|Usage|Billing/i.test(bodyText);
      })();

      if (typeof window.__museRefreshBackendQuota === 'function') window.__museRefreshBackendQuota(false);
      if (typeof window.__museVerifySession === 'function') window.__museVerifySession(false);
      if (!window.__museApiEmail && typeof window.__museRefreshIdentity === 'function') window.__museRefreshIdentity();

      if (isDegradedSettings) {
        if (!window.__museAuthCheck || window.__museAuthCheck.inflight || !window.__museAuthCheck.checkedAt) return mk({});
        if (window.__museAuthCheck.status === 'invalid' && (window.__museAuthCheck.failCount || 0) >= 2) return mk({ loggedOut: true, staleSession: true });
        return mk({ pageError: '登录态异常，请退出或清理重登' });
      }
      if (!hasComposer && !hasAppChrome && window.__museAuthCheck && window.__museAuthCheck.status === 'invalid' && (window.__museAuthCheck.failCount || 0) >= 2) return mk({ loggedOut: true, staleSession: true });
      if (!hasComposer && !hasAppChrome && !/^\/(settings|profile|account)\b/.test(path) && (!window.__museAuthCheck || window.__museAuthCheck.status !== 'ok')) return mk({});

      if (window.__museApiEmail) cands.push(window.__museApiEmail);

      // Extract ONLY explicitly keyed Meta/Muse login-identity email fields from __next_f
      // (never unkeyed chat strings, and never connected mailbox / integration / settings DOM text!)
      try {
        if (Array.isArray(self.__next_f)) {
          const nfLen = self.__next_f.length;
          if (window.__museNextFLen !== nfLen) {
            window.__museNextFLen = nfLen;
            const nfEmails = [];
            const keyedEmailRe = /\\?"(?:user_email|userEmail|primary_email|primaryEmail|billing_email|billingEmail|customer_email|customerEmail|login_email|loginEmail|account_email|accountEmail|verified_email|verifiedEmail)\\?"\s*:\s*\\?"([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\\?"/g;
            for (let i = 0; i < nfLen; i++) {
              const entry = self.__next_f[i];
              const s = Array.isArray(entry) && typeof entry[1] === 'string' ? entry[1] : (typeof entry === 'string' ? entry : '');
              if (s && s.includes('@') && s.length < 180000 && !/gmail|outlook|imap|smtp|connector|integration|connected_account|mailbox|mcp_server/i.test(s)) {
                let km;
                while ((km = keyedEmailRe.exec(s)) !== null) nfEmails.push(km[1]);
              }
            }
            window.__museNextFEmails = nfEmails;
          }
          if (Array.isArray(window.__museNextFEmails)) cands.push(...window.__museNextFEmails);
        }
      } catch (_) {}

      const valid = [...new Set(cands.map((c) => c.toLowerCase()))].filter((c) => !bad.test(c) && !c.endsWith('@example.com') && !c.endsWith('@sentry.io'));
      const foundEmail = valid.find((e) => !prov.test(e)) || valid[0] || '';

      const extractLiveAvatar = () => {
        if (window.__museAvatarData && (Date.now() - (window.__museAvatarAt || 0) < 300000)) {
          return window.__museAvatarData;
        }
        const primarySelectors = [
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
          'button[aria-label*="Profile" i] img',
          'button[aria-label*="Account" i] img'
        ];
        const fallbackSelectors = [
          'header [class*="avatar" i] img',
          'nav [class*="avatar" i] img',
          '[class*="avatar" i] img'
        ];
        const pickFrom = (selList) => {
          for (const sel of selList) {
            const isHatch = sel.includes('hatch');
            const list = document.querySelectorAll(sel);
            for (const el of list) {
              if (el.closest && el.closest('.landing-rebus-avatar-slot')) continue;
              if (!isHatch && el.closest && el.closest('article, [data-testid*="message" i], [class*="emoji" i], [class*="sticker" i]')) continue;
              const r = el.getBoundingClientRect();
              if (!isHatch && (r.width < 24 || r.height < 24 || r.width > 520 || Math.abs(r.width - r.height) > 64)) continue;
              if (isHatch && r.width > 520) continue;
              if (el.tagName === 'VIDEO' && el.readyState >= 2 && el.videoWidth > 0) return el;
              if (el.tagName === 'IMG' && el.complete && el.naturalWidth > 0) return el;
            }
          }
          return null;
        };
        let target = pickFrom(primarySelectors);
        if (!target && window.__museApiAvatar) return window.__museApiAvatar;
        if (!target) target = pickFrom(fallbackSelectors);
        if (!target) return window.__museApiAvatar || window.__museAvatarData || '';
        const isVideo = target.tagName === 'VIDEO';
        const baseSrc = target.currentSrc || target.src || target.poster || (isVideo ? 'live-video' : '');
        const nowTs = Date.now();
        if (window.__museAvatarData && window.__museAvatarKey === baseSrc && (!isVideo || (nowTs - (window.__museAvatarAt || 0) < 300000))) {
          return window.__museAvatarData;
        }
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
            window.__museAvatarKey = baseSrc;
            window.__museAvatarAt = nowTs;
            window.__museAvatarData = dataUrl;
            return dataUrl;
          }
        } catch (_) {}
        if (!isVideo && target.src && target.src.startsWith('http')) return target.src;
        return window.__museApiAvatar || window.__museAvatarData || '';
      };

      // Native-driven auto-approve scan: bypasses WKWebView/Chromium timer throttling when minimized or hidden to tray
      if (window.__museAutoApprove === true && typeof window.__museScanAutoApprove === 'function') {
        try { window.__museScanAutoApprove(); } catch (_) {}
      }

      // Live Muse bot status: needs_auth > working > idle
      let botStatus = 'idle';
      if ((typeof window.__museHasPendingApproval === 'function' && window.__museHasPendingApproval())
          || (typeof window.__museFindAuthPrompt === 'function' && window.__museFindAuthPrompt())) {
        botStatus = 'needs_auth';
      } else {
        const stopBtn = Array.from(document.querySelectorAll('button[aria-label*="停止"], button[aria-label*="Stop" i], button[data-testid*="stop" i], [aria-busy="true"]'))
          .some((el) => el.offsetParent !== null && el.getBoundingClientRect().width >= 12);
        const hatchBusy = Array.from(document.querySelectorAll('[data-hatch-status], [data-agent-status], [class*="thinking" i], [class*="working" i]'))
          .some((el) => {
            if (el.offsetParent === null) return false;
            const st = ((el.getAttribute('data-hatch-status') || el.getAttribute('data-agent-status') || el.textContent || '') + '').toLowerCase();
            return /work|think|search|run|generat|stream|busy|思考|工作中|搜索中|生成中|处理中/.test(st);
          });
        if (stopBtn || hatchBusy) botStatus = 'working';
      }

      const avatar = extractLiveAvatar();
      let detail = window.__museQuotaDetail || null;
      if (!detail) { try { const c = localStorage.getItem('__muse_cached_quota_detail_v2__'); if (c) detail = JSON.parse(c); } catch (_) {} }
      const quotaText = detail ? (detail.planValue || detail.planLabel) : ((window.__museQuota && window.__museQuota.text) || '');
      const quotaPct = detail && typeof detail.planUsedPercent === 'number' ? Math.max(0, Math.min(100, 100 - detail.planUsedPercent)) : (window.__museQuota ? window.__museQuota.pct : null);
      const autoApproveCount = Math.max(0, Math.floor(Number(window.__museAutoApproveCount) || 0));
      const tailText = getBodyText().slice(-500);
      const videoLimitHit = /(?:视频(?:生成)?(?:额度|次数|配额).{0,10}(?:上限|已满|用完|不足|达到限制|明天再试|7\s*天)|(?:达到|超出|已达).{0,8}视频(?:生成)?(?:上限|限额|限制)|video\s+(?:generation\s+)?(?:limit|quota)\s+(?:reached|exceeded|exhausted)|reached\s+(?:your\s+)?(?:daily|weekly)?\s*video\s+limit)/i.test(tailText);
      return mk({ auth: true, email: foundEmail, displayName: window.__museApiName || '', avatar, botStatus, autoApproveCount, videoLimitHit, quotaText, quotaPct, quotaDetail: detail });
    } catch (_) {
      return JSON.stringify({ auth: false, loggedOut: false, staleSession: false, pageError: '', email: '', emailAuthoritative: false, typed: '', displayName: '', avatar: '', botStatus: 'idle', autoApproveCount: 0, quotaText: '', quotaPct: null, quotaDetail: null });
    }
  })();
  """#

  /// Ultra-lightweight (<1ms, zero network/canvas) bot status probe for background warm accounts.
  static let lightBotStatusProbeJs: String = #"""
  (() => {
    try {
      if (window.__museAutoApprove === true && typeof window.__museScanAutoApprove === 'function') {
        try { window.__museScanAutoApprove(); } catch (_) {}
      }
      const cnt = Math.max(0, Math.floor(Number(window.__museAutoApproveCount) || 0));
      let status = 'idle';
      if ((typeof window.__museHasPendingApproval === 'function' && window.__museHasPendingApproval())
          || (typeof window.__museFindAuthPrompt === 'function' && window.__museFindAuthPrompt())) {
        status = 'needs_auth';
      } else {
        const stopBtn = Array.from(document.querySelectorAll('button[aria-label*="停止"], button[aria-label*="Stop" i], button[data-testid*="stop" i], [aria-busy="true"]'))
          .some((el) => { try { const st = getComputedStyle(el); return st.display !== 'none' && st.visibility !== 'hidden'; } catch (_) { return false; } });
        if (stopBtn) {
          status = 'working';
        } else {
          const hatchBusy = Array.from(document.querySelectorAll('[data-hatch-status], [data-agent-status], [class*="thinking" i], [class*="working" i]'))
            .some((el) => {
              const st = ((el.getAttribute('data-hatch-status') || el.getAttribute('data-agent-status') || el.textContent || '') + '').toLowerCase();
              return /work|think|search|run|generat|stream|busy|思考|工作中|搜索中|生成中|处理中/.test(st);
            });
          if (hatchBusy) status = 'working';
        }
      }
      return JSON.stringify({ status, autoApproveCount: cnt });
    } catch (_) {
      return JSON.stringify({ status: 'idle', autoApproveCount: 0 });
    }
  })();
  """#

  /// Lightweight (<0.5ms) reflow & visibility nudge when a hidden warm WKWebView returns
  /// to foreground or closes a file upload panel, preventing WebKit / ResizeObserver / composer
  /// quote & attachment preview strips from staying stuck collapsed.
  static let foregroundResumeReflowJs: String = #"""
  (() => {
    try {
      requestAnimationFrame(() => {
        try {
          document.dispatchEvent(new Event('visibilitychange'));
          window.dispatchEvent(new Event('focus'));
          window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
          if (navigator.onLine !== false) {
            window.dispatchEvent(new Event('online'));
          }
        } catch (_) {}
      });
    } catch (_) {}
  })();
  """#

  static let wakeGroupWebViewJs: String = #"""
  (() => {
    try {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      const txt = (document.body && document.body.innerText) || '';
      const connecting = /(?:正在连接|连接中|Connecting|Reconnecting|离线|重连中)/i.test(txt.slice(0, 600));
      return JSON.stringify({ connecting });
    } catch (_) {
      return JSON.stringify({ connecting: false });
    }
  })();
  """#

  static func buildGroupThreadProbeJs(adapter: SiteAdapterConfig) -> String {
    let payloadJson = "{\"adapter\":\(jsonString(adapter))}"
    return #"""
    (() => {
      try {
        const adapter = (__PAYLOAD__).adapter;
        const isVis = (el, minW = 16, minH = 12) => {
          if (!el || !el.isConnected) return false;
          const r = el.getBoundingClientRect();
          if (r.width < minW || r.height < minH) return false;
          let cur = el;
          for (let d = 0; cur && cur.nodeType === 1 && d < 8; d++) {
            try {
              const st = getComputedStyle(cur);
              if (st.display === 'none' || st.visibility === 'hidden') return false;
              const op = parseFloat(st.opacity);
              if (!Number.isNaN(op) && op < 0.05) return false;
            } catch (_) {}
            cur = cur.parentElement;
          }
          return true;
        };
        const isUsableComposer = (el) => {
          if (!el || el.disabled || el.readOnly) return false;
          if (el.getAttribute('aria-disabled') === 'true') return false;
          if (el.getAttribute('contenteditable') === 'false') return false;
          const type = (el.getAttribute('type') || '').toLowerCase();
          if (type === 'hidden' || type === 'password' || type === 'email' || type === 'search') return false;
          const ph = ((el.getAttribute('placeholder') || el.getAttribute('aria-label') || '') + '').toLowerCase();
          if (/\b(search|filter)\b|搜索|搜尋|筛选|篩選/.test(ph)) return false;
          return isVis(el, 80, 16);
        };
        let composer = null;
        for (const sel of (adapter.composerSelectors || [])) {
          if (!sel) continue;
          try {
            const matched = Array.from(document.querySelectorAll(sel)).filter(isUsableComposer);
            if (matched.length > 0) {
              matched.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
              composer = matched[0];
              break;
            }
          } catch (_) {}
        }
        if (!composer) {
          const candidates = Array.from(document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]'))
            .filter((el) => isUsableComposer(el) && isVis(el, 100, 16));
          candidates.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
          composer = candidates[0] || null;
        }
        const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim();
        // Require a creation verb, the word 新, or a leading +: a bare
        // 旁聊/對話/聊天 control usually opens a drawer/list and must not be
        // treated as a new-thread entry.
        const newThreadRe = /^(?:(?:副聊天室|旁聊)\s*[+＋]|[+＋]\s*(?:副聊天室|旁聊|对话|對話|聊天|新建|新增|new)|(?:新建|建立|新增|开始|開始|发起|發起|开启|開啟|创建|創建|开|開)\s*新?(?:副聊天室|旁聊|对话|對話|聊天)|新(?:副聊天室|旁聊|对话|對話|聊天)|(?:new|create|start|open)\s+(?:side\s+)?(?:chat|conversation|thread)|新建|新增|new)\s*(?:[+＋›>])?$/i;
        let hasNewChatButton = false;
        for (const sel of (adapter.newChatSelectors || [])) {
          if (!sel) continue;
          try {
            if (Array.from(document.querySelectorAll(sel)).some((el) => isVis(el, 14, 14) && !el.disabled && el.getAttribute('aria-disabled') !== 'true')) {
              hasNewChatButton = true;
              break;
            }
          } catch (_) {}
        }
        if (!hasNewChatButton) {
          hasNewChatButton = Array.from(document.querySelectorAll('button, a, [role="button"], [role="menuitem"], [role="option"], [role="tab"]'))
            .some((el) => isVis(el, 14, 14) && !el.disabled && el.getAttribute('aria-disabled') !== 'true'
              && (newThreadRe.test(clean((el.innerText || '').split(/\r?\n/)[0] || ''))
                || newThreadRe.test(clean(el.getAttribute('aria-label') || el.getAttribute('title') || ''))));
        }
        const path = (location.pathname || '').toLowerCase();
        const loginInputs = document.querySelectorAll('input[type="password"], input[type="email"]');
        let hasLoginForm = false;
        for (const inp of loginInputs) { if (isVis(inp, 40, 18)) { hasLoginForm = true; break; } }
        // loggedOut is strong evidence only (auth check invalid or a login
        // route). A visible email/password field is reported separately as
        // hasLoginForm: it also appears on settings/profile pages, so the
        // Rust side requires it to persist before calling it logged out.
        const loggedOut = Boolean(
          (window.__museAuthCheck && window.__museAuthCheck.status === 'invalid')
          || /^\/(login|signin|signup|auth)\b/.test(path)
        );
        const bodyTxt = (document.body && document.body.innerText) || '';
        // Only a retry control corroborates a page error. A visible
        // 退出/Log out control is normal chrome on healthy pages and must
        // not turn chat content like a lone "Not found" line into an error.
        const hasRetryBtn = Array.from(document.querySelectorAll('button, a, [role="button"]')).some((el) => {
          if (!isVis(el, 16, 12)) return false;
          const label = clean(el.innerText || el.getAttribute('aria-label') || '');
          return /^(?:重试|重試|再試一次|Try again|Retry)$/i.test(label);
        });
        const pageError = Boolean(
          /^\/blocked\b/.test(path)
          || (/(?:^|\n)\s*(?:出错了|出錯了|Something went wrong|Application Error|应用出错|應用出錯|页面不存在|頁面不存在|Page not found|Not found)\s*(?:\n|$)/i.test(bodyTxt) && hasRetryBtn)
        );
        // DOM evidence for "this is an empty/new conversation": count real
        // message nodes (adapter assistant selectors plus role/bubble
        // markers, excluding page chrome) and measure message-list text.
        // The Rust side compares these before/after a new-chat click; an
        // unknown selector set yields 0/-1 and simply never proves emptiness
        // by itself.
        const messageNodes = new Set();
        const messageSelectors = [...(adapter.assistantMessageSelectors || []),
          '[data-message-author-role]', '[data-role="user"]', '[data-role="assistant"]', '[data-testid="message-bubble"]', '[data-testid="message-text"]', '[data-testid="user-message"]', '[data-testid="assistant-message"]'];
        for (const sel of messageSelectors) {
          if (!sel) continue;
          try {
            document.querySelectorAll(sel).forEach((el) => {
              if (el.closest && el.closest('nav, aside, header, footer, form')) return;
              if (isVis(el, 20, 12)) messageNodes.add(el);
            });
          } catch (_) {}
        }
        // Fallback visible-text measurement for layouts without <main> or a
        // recognised message list. Count text nodes only, excluding
        // navigation/sidebar/header/footer/form chrome and button labels,
        // so chat titles in a drawer do not inflate a blank side chat while
        // a real transcript still measures large.
        const visibleTextLength = (root, cap = 6000) => {
          if (!root) return -1;
          let total = 0;
          try {
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            let node = walker.nextNode();
            while (node) {
              const parent = node.parentElement;
              const text = clean(node.nodeValue || '');
              if (text && parent) {
                const excluded = parent.closest
                  && parent.closest('nav, aside, header, footer, form, script, style, noscript, [role="navigation"], [aria-hidden="true"], button, a, [role="button"], [role="menuitem"], [role="tab"]');
                const inComposer = composer && composer.contains && composer.contains(parent);
                let visible = true;
                try {
                  if (typeof parent.checkVisibility === 'function') {
                    visible = parent.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
                  } else {
                    const st = getComputedStyle(parent);
                    visible = st.display !== 'none' && st.visibility !== 'hidden';
                  }
                } catch (_) {}
                if (!excluded && !inComposer && visible) {
                  total += text.length;
                  if (total >= cap) return total;
                }
              }
              node = walker.nextNode();
            }
          } catch (_) { return -1; }
          return total;
        };
        let messageListTextLength = -1;
        const messageListSelectors = [...(adapter.messageListSelectors || []),
          '[data-testid="message-list"]', '[data-testid*="chat-messages" i]',
          '[data-testid*="message-feed" i]', '[data-testid*="messages" i]',
          '[class*="message-list" i]', '[class*="chat-messages" i]'];
        for (const sel of messageListSelectors) {
          if (!sel) continue;
          try {
            const list = Array.from(document.querySelectorAll(sel))
              .find((el) => isVis(el, 120, 40) && !(composer && el.contains && el.contains(composer)));
            if (list) { messageListTextLength = visibleTextLength(list); break; }
          } catch (_) {}
        }
        const composerText = composer
          ? clean(composer.value !== undefined ? composer.value : (composer.innerText || composer.textContent || ''))
          : '';
        const signature = (value) => {
          const text = String(value || '');
          let hash = 2166136261;
          for (let i = 0; i < text.length; i++) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
          }
          return (hash >>> 0).toString(16);
        };
        const mainEl = document.querySelector('main, [role="main"]');
        const measuredMainTextLength = mainEl ? visibleTextLength(mainEl) : -1;
        // Chat column = smallest composer ancestor tall/wide enough to be
        // the conversation pane; this scopes fallback text away from any
        // non-semantic sidebar that body text would otherwise include.
        let chatColumnEl = null;
        if (composer) {
          let cur = composer.parentElement;
          const winH = window.innerHeight || 800;
          const winW = window.innerWidth || 1000;
          while (cur && cur !== document.body) {
            const r = cur.getBoundingClientRect();
            if (r.height >= winH * 0.45 && r.width >= 260 && r.width <= winW * 0.92) { chatColumnEl = cur; break; }
            cur = cur.parentElement;
          }
        }
        const chatColumnTextLength = chatColumnEl ? visibleTextLength(chatColumnEl) : -1;
        const bodyTextLength = visibleTextLength(document.body);
        const fallbackTextLength = chatColumnTextLength >= 0 ? chatColumnTextLength : bodyTextLength;
        // No <main> (v4 field layout): report the scoped fallback as the
        // main-area measurement instead of -1, so adopt/evidence logic and
        // diagnostics always have a known text length when body exists.
        const mainTextLength = measuredMainTextLength >= 0 ? measuredMainTextLength : fallbackTextLength;
        const composerSignature = composer
          ? signature([composer.tagName, composer.getAttribute('placeholder') || '', composer.getAttribute('aria-label') || '', composer.getAttribute('data-testid') || ''].join('|'))
          : '';
        const activeEl = Array.from(document.querySelectorAll('[aria-current="page"], [aria-current="true"], [aria-selected="true"], [data-active="true"], [data-selected="true"]'))
          .find((el) => isVis(el, 14, 12));
        const activeItemSignature = activeEl
          ? signature([activeEl.tagName, activeEl.getAttribute('href') || '', clean(activeEl.innerText || activeEl.getAttribute('aria-label') || '')].join('|'))
          : '';
        const visibleButtonLabels = [];
        const labelSeen = new Set();
        // Diagnostics: short known chrome labels only. Chat titles and
        // sentence-like labels must never be echoed into error messages.
        const diagChromeLabelRe = /^[+＋]?\s*(?:聊天室|副聊天室|新副聊天室|新增副聊天室|建立副聊天室|開始副聊天室|開啟副聊天室|创建副聊天室|开始副聊天室|开启副聊天室|副聊天室選項|副聊天室选项|主要聊天室|主要聊天|建立空間|建立空间|旁聊|新旁聊|建立旁聊|新增旁聊|開始旁聊|開啟旁聊|开始旁聊|开启旁聊|對話|对话|新對話|新对话|建立對話|建立对话|新增對話|新增对话|聊天|新聊天|新建|新增|選單|菜单|側邊欄|侧边栏|chats?|side\s+chats?|new\s+side\s+chat|new\s+chat|threads?|conversation|menu|sidebar|drawer|new)\s*[+＋›>]?$/i;
        for (const el of Array.from(document.querySelectorAll('button, a, [role="button"], [role="menuitem"], [role="tab"]'))) {
          if (!isVis(el, 14, 14) || el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
          const label = clean(el.getAttribute('aria-label') || el.getAttribute('title') || (el.innerText || '').split(/\r?\n/)[0] || '');
          if (!label || label.length > 18 || /\d/.test(label) || !diagChromeLabelRe.test(label) || labelSeen.has(label)) continue;
          labelSeen.add(label);
          visibleButtonLabels.push(label);
          if (visibleButtonLabels.length >= 12) break;
        }
        return JSON.stringify({
          ok: true,
          url: location.href,
          pathname: location.pathname || '/',
          title: document.title || '',
          titleSignature: signature(document.title || ''),
          composerSignature,
          activeItemSignature,
          urlSignature: signature((location.search || '') + (location.hash || '')),
          hasComposer: Boolean(composer),
          composerEmpty: Boolean(composer && !composerText),
          hasNewChatButton,
          loggedOut,
          hasLoginForm,
          pageError,
          messageNodeCount: messageNodes.size,
          messageListTextLength,
          mainTextLength,
          bodyTextLength,
          chatColumnTextLength,
          fallbackTextLength,
          visibleButtonLabels,
        });
      } catch (err) {
        return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
      }
    })();
"""#.replacingOccurrences(of: "__PAYLOAD__", with: payloadJson)
  }

  static func buildGroupNewThreadClickJs(adapter: SiteAdapterConfig) -> String {
    let payloadJson = "{\"adapter\":\(jsonString(adapter))}"
    return #"""
    (() => {
      try {
        const adapter = (__PAYLOAD__).adapter;
        const beforeUrl = location.href;
        const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim();
        const isVis = (el, minW = 14, minH = 14) => {
          if (!el || !el.isConnected) return false;
          const r = el.getBoundingClientRect();
          if (r.width < minW || r.height < minH) return false;
          let cur = el;
          for (let d = 0; cur && cur.nodeType === 1 && d < 8; d++) {
            try {
              const st = getComputedStyle(cur);
              if (st.display === 'none' || st.visibility === 'hidden') return false;
              const op = parseFloat(st.opacity);
              if (!Number.isNaN(op) && op < 0.05) return false;
            } catch (_) {}
            cur = cur.parentElement;
          }
          return true;
        };
        const isEnabled = (el) => Boolean(el && !el.disabled && el.getAttribute('aria-disabled') !== 'true');
        const normalizeLabel = (v) => clean(v).replace(/^[+＋]\s*/, '').replace(/\s*[+＋›>]$/, '').trim();
        const rawLabelOf = (el) => clean((el.innerText || '').split(/\r?\n/)[0] || '')
          || clean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
        const rawAriaOf = (el) => clean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
        const labelOf = (el) => normalizeLabel((el.innerText || '').split(/\r?\n/)[0] || '')
          || normalizeLabel(el.getAttribute('aria-label') || el.getAttribute('title') || '');
        const ariaOf = (el) => normalizeLabel(el.getAttribute('aria-label') || el.getAttribute('title') || '');
        // At least one creation marker is mandatory: a leading +, a creation
        // verb, or 新. Bare 旁聊/副聊天室/副聊天室選項 is a drawer/list
        // entry, not a create action; + 副聊天室, 新副聊天室, 建立副聊天室,
        // + 旁聊, 新旁聊 and 建立旁聊 remain valid explicit entries.
        const explicitSideRe = /^(?:(?:副聊天室|旁聊)\s*[+＋]|[+＋]\s*(?:副聊天室|旁聊)|(?:新建|建立|新增|开始|開始|发起|發起|开启|開啟|创建|創建|开|開)\s*新?(?:副聊天室|旁聊)|新(?:副聊天室|旁聊)|(?:new|create|start|open)\s+side\s+(?:chat|conversation|thread))\s*[+＋›>]?$/i;
        const genericNewRe = /^(?:[+＋]\s*(?:对话|對話|聊天)|(?:新建|建立|新增|开始|開始|发起|發起|开启|開啟|创建|創建|开|開)\s*新?(?:对话|對話|聊天)|新(?:对话|對話|聊天)|(?:new|create|start|open)\s+(?:chat|conversation|thread)|新建|新增|New)\s*[+＋›>]?$/i;
        const clickables = Array.from(document.querySelectorAll(
          'button, a, [role="button"], [role="menuitem"], [role="option"], [role="tab"], [role="listitem"], [role="treeitem"], [tabindex="0"]'
        )).filter((el) => isVis(el) && isEnabled(el));

        // Prefer an explicit side-chat action when the drawer is open. This is
        // stronger evidence than a generic header "New chat" control.
        let target = clickables.find((el) => explicitSideRe.test(rawLabelOf(el)) || explicitSideRe.test(rawAriaOf(el)));
        let method = target ? 'explicit_side_chat_label' : '';
        if (!target) {
          for (const sel of (adapter.newChatSelectors || [])) {
            if (!sel) continue;
            try {
              target = Array.from(document.querySelectorAll(sel)).find((el) => isVis(el) && isEnabled(el));
            } catch (_) { target = null; }
            if (target) { method = 'adapter_selector'; break; }
          }
        }
        if (!target) {
          target = clickables.find((el) => genericNewRe.test(rawLabelOf(el)) || genericNewRe.test(rawAriaOf(el)));
          if (target) method = 'generic_new_chat_label';
        }
        if (!target) {
          const visibleButtonLabels = [];
          const seen = new Set();
          const diagChromeLabelRe = /^[+＋]?\s*(?:聊天室|副聊天室|新副聊天室|新增副聊天室|建立副聊天室|開始副聊天室|開啟副聊天室|创建副聊天室|开始副聊天室|开启副聊天室|副聊天室選項|副聊天室选项|主要聊天室|主要聊天|建立空間|建立空间|旁聊|新旁聊|建立旁聊|新增旁聊|開始旁聊|開啟旁聊|开始旁聊|开启旁聊|對話|对话|新對話|新对话|建立對話|建立对话|新增對話|新增对话|聊天|新聊天|新建|新增|選單|菜单|側邊欄|侧边栏|chats?|side\s+chats?|new\s+side\s+chat|new\s+chat|threads?|conversation|menu|sidebar|drawer|new)\s*[+＋›>]?$/i;
          for (const el of clickables) {
            const label = rawLabelOf(el) || rawAriaOf(el);
            if (!label || label.length > 18 || /\d/.test(label) || !diagChromeLabelRe.test(label) || seen.has(label)) continue;
            seen.add(label);
            visibleButtonLabels.push(label);
            if (visibleButtonLabels.length >= 12) break;
          }
          return JSON.stringify({ ok: true, clicked: false, beforeUrl, visibleButtonLabels, error: '未找到新对话入口' });
        }
        const label = labelOf(target) || ariaOf(target);
        const rect = target.getBoundingClientRect();
        const clientX = rect.width > 0 ? Math.round(rect.left + rect.width / 2) : 1;
        const clientY = rect.height > 0 ? Math.round(rect.top + rect.height / 2) : 1;
        const base = { bubbles: true, cancelable: true, view: window, clientX, clientY, button: 0 };
        const clickEvents = [];
        try { target.scrollIntoView({ block: 'center', inline: 'center' }); } catch (_) {}
        try { target.focus(); } catch (_) {}
        // One full pointer/mouse sequence, matching the existing send-button
        // script. React controls that ignore a bare .click() often listen
        // for pointerdown/mousedown; dispatching the sequence once (rather
        // than click() twice) avoids creating two chats.
        try {
          if (typeof PointerEvent === 'function') {
            target.dispatchEvent(new PointerEvent('pointerdown', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1 }));
            clickEvents.push('pointerdown');
          }
        } catch (_) {}
        try { target.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 })); clickEvents.push('mousedown'); } catch (_) {}
        try {
          if (typeof PointerEvent === 'function') {
            target.dispatchEvent(new PointerEvent('pointerup', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 0 }));
            clickEvents.push('pointerup');
          }
        } catch (_) {}
        try { target.dispatchEvent(new MouseEvent('mouseup', { ...base, buttons: 0 })); clickEvents.push('mouseup'); } catch (_) {}
        try {
          if (typeof target.click === 'function') target.click();
          else target.dispatchEvent(new MouseEvent('click', base));
          clickEvents.push('click');
        } catch (_) {}
        return JSON.stringify({
          ok: true,
          clicked: true,
          beforeUrl,
          label,
          method,
          clickEvents,
          targetTag: String(target.tagName || '').toLowerCase(),
          targetRole: target.getAttribute('role') || '',
        });
      } catch (err) {
        return JSON.stringify({ ok: false, clicked: false, error: String(err && (err.message || err)) });
      }
    })();
"""#.replacingOccurrences(of: "__PAYLOAD__", with: payloadJson)
  }

  static func buildGroupSendJs(adapter: SiteAdapterConfig, jobId: String, promptText: String, attachments: [GroupChatAttachment] = [], recoverOnly: Bool = false, recoverLastText: String = "", requiredThreadId: String? = nil) -> String {
    // requiredThreadId: nil = no check (relay sends to the visible chat), "" = only an unsaved new thread, otherwise that exact thread.
    let payloadJson = "{\"requiredThreadId\":\(requiredThreadId.map { jsonString($0) } ?? "null"),\"adapter\":\(jsonString(adapter)),\"jobId\":\(jsonString(jobId)),\"promptText\":\(jsonString(promptText)),\"attachments\":\(jsonString(attachments)),\"recoverOnly\":\(recoverOnly ? "true" : "false"),\"recoverLastText\":\(jsonString(recoverLastText))}"
    return #"""
    (() => {
      try {
        const __args = __PAYLOAD__;
        const adapter = __args.adapter;
        const jobId = __args.jobId;
        const promptText = __args.promptText;
        const attachments = __args.attachments || [];
        const recoverOnly = __args.recoverOnly === true;
        const recoverLastText = __args.recoverLastText || '';
        const requiredThreadId = __args.requiredThreadId;
        const onRequiredThread = () => {
          if (typeof requiredThreadId !== 'string') return true;
          const m = (location.pathname || '').match(/^\/(?:c|chat|thread|s)\/([^/]+)/);
          if (!m) return false;
          let id = m[1];
          try { id = decodeURIComponent(m[1]); } catch (_) {}
          return requiredThreadId ? id === requiredThreadId : /^(?:new|new-chat|new_chat|create|draft)$/i.test(id);
        };
        if (!onRequiredThread()) {
          return JSON.stringify({ ok: false, status: 'wrong_thread', error: '当前页面不是本群聊的专属副聊天室，已阻止发送以免污染主聊天' });
        }
        const host = (location.hostname || '').toLowerCase();
        const path = (location.pathname || '').toLowerCase();
        const isVis = (el, minW = 16, minH = 12) => {
          if (!el || !el.isConnected) return false;
          const r = el.getBoundingClientRect();
          if (r.width < minW || r.height < minH) return false;
          let cur = el;
          for (let d = 0; cur && cur.nodeType === 1 && d < 8; d++) {
            try {
              const st = getComputedStyle(cur);
              if (st.display === 'none' || st.visibility === 'hidden') return false;
              const op = parseFloat(st.opacity);
              if (!Number.isNaN(op) && op < 0.05) return false;
            } catch (_) {}
            cur = cur.parentElement;
          }
          return true;
        };

        if (window.__museAutoApprove === true && typeof window.__museScanAutoApprove === 'function') {
          if (window.__museScanAutoApprove()) return JSON.stringify({ ok: false, status: 'retry_soon', error: '' });
        }
        if ((typeof window.__museHasPendingApproval === 'function' && window.__museHasPendingApproval())
            || (typeof window.__museFindAuthPrompt === 'function' && window.__museFindAuthPrompt())) {
          return JSON.stringify({ ok: false, status: 'needs_auth', error: '检测到页面授权确认，请前往该账号页面点击允许' });
        }

        const loginInputs = document.querySelectorAll('input[type="password"], input[type="email"]');
        let hasLoginForm = false;
        for (const inp of loginInputs) { if (isVis(inp, 40, 18)) { hasLoginForm = true; break; } }

        const isUsableComposer = (el) => {
          if (!el || el.disabled || el.readOnly) return false;
          if (el.getAttribute('aria-disabled') === 'true') return false;
          if (el.getAttribute('contenteditable') === 'false') return false;
          const type = (el.getAttribute('type') || '').toLowerCase();
          if (type === 'hidden' || type === 'password' || type === 'email' || type === 'search') return false;
          const ph = ((el.getAttribute('placeholder') || el.getAttribute('aria-label') || '') + '').toLowerCase();
          if (/\b(search|filter)\b|搜索|筛选/.test(ph)) return false;
          return isVis(el, 80, 16);
        };

        let composer = null;
        for (const sel of (adapter.composerSelectors || [])) {
          if (!sel) continue;
          try {
            const matched = Array.from(document.querySelectorAll(sel)).filter(isUsableComposer);
            if (matched.length > 0) {
              matched.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
              composer = matched[0];
              break;
            }
          } catch (_) {}
        }
        if (!composer) {
          const candidates = Array.from(document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]'))
            .filter((el) => isUsableComposer(el) && isVis(el, 100, 16));
          candidates.sort((a, b) => {
            const score = (el) => {
              let s = el.getBoundingClientRect().bottom;
              if (el.closest('form')) s += 400;
              if (el.tagName === 'TEXTAREA' || el.id === 'prompt-textarea') s += 120;
              return s;
            };
            return score(b) - score(a);
          });
          composer = candidates[0] || null;
        }

        if (!composer) {
          if ((window.__museAuthCheck && window.__museAuthCheck.status === 'invalid') || hasLoginForm || /^\/(login|signin|signup|auth)\b/.test(path)) {
            return JSON.stringify({ ok: false, status: 'logged_out', error: '该账号登录态已失效，请前往重新登录' });
          }
          const bodyTxt = (document.body && document.body.innerText) || '';
          const hasRetryBtn = Array.from(document.querySelectorAll('button, a, [role="button"]')).some((el) => {
            if (!isVis(el, 16, 12)) return false;
            const label = ((el.innerText || el.getAttribute('aria-label') || '') + '').trim();
            return /^(?:重试|Try again|退出|Log out)$/i.test(label);
          });
          if (/^\/blocked\b/.test(path) || (/(?:^|\n)\s*(?:出错了|Something went wrong|Application Error|应用出错)\s*(?:\n|$)/.test(bodyTxt) && hasRetryBtn)) {
            return JSON.stringify({ ok: false, status: 'page_error', error: '该账号页面出错，请检查代理或清理重登' });
          }
          return JSON.stringify({ ok: false, status: 'no_composer', error: '当前页面未找到聊天输入框，请切换至该账号页检查登录状态' });
        }

        const resolveChatColumn = (comp) => {
          const winH = window.innerHeight || document.documentElement.clientHeight || 800;
          if (comp && comp.isConnected) {
            let cur = comp.parentElement;
            while (cur && cur !== document.body && cur !== document.documentElement) {
              const r = cur.getBoundingClientRect();
              if (r.height >= winH * 0.5 && r.width >= 220) return cur;
              cur = cur.parentElement;
            }
          }
          return document.querySelector('main, [role="main"]') || document.body;
        };
        const resolveComposerBar = (comp, col) => {
          const winH = window.innerHeight || document.documentElement.clientHeight || 800;
          if (!comp || !comp.isConnected) return null;
          let bar = comp;
          let cur = comp.parentElement;
          while (cur && cur !== col && cur !== document.body) {
            const r = cur.getBoundingClientRect();
            if (r.height >= winH * 0.36) break;
            bar = cur;
            cur = cur.parentElement;
          }
          return bar;
        };

        const chatCol = resolveChatColumn(composer);
        const composerBar = resolveComposerBar(composer, chatCol);
        const colRect = chatCol.getBoundingClientRect();

        const adapterAsst = Array.isArray(adapter.assistantMessageSelectors) ? adapter.assistantMessageSelectors.filter(Boolean) : [];
        const baseMsgSelector = '[data-message-author-role], [data-role], [data-testid="message-bubble"], [data-testid="message-text"], [data-testid*="assistant" i], [data-testid*="response" i], [data-testid*="turn" i], article, [class*="markdown" i], [class*="prose" i]';
        const msgSelector = adapterAsst.length ? adapterAsst.join(', ') + ', ' + baseMsgSelector : baseMsgSelector;
        const isExcludedContainer = (el) => Boolean((composerBar && composerBar.contains(el)) || (el.closest && el.closest('nav, aside, header, footer, form')));
        const isMessageWrapper = (el) => {
          const tid = (el.getAttribute('data-testid') || '').toLowerCase();
          if (/list|container|scroll|wrapper|feed|history|timestamp|time|date|header|footer|avatar/.test(tid)) return true;
          const nested = el.querySelectorAll('[data-message-author-role], [data-role], [data-testid="message-bubble"], [data-testid="message-text"], article').length;
          return nested > 1;
        };
        const extractCleanText = (rootNode, skipChrome) => {
          if (!rootNode) return '';
          const skipSel = skipChrome
            ? 'nav, aside, header, footer, form, button, script, style, time, svg, noscript, template, [hidden], [aria-hidden="true"]'
            : 'script, style, time, svg, noscript, template, [hidden], [aria-hidden="true"]';
          const blockSel = 'p, div, li, tr, h1, h2, h3, h4, h5, h6, pre, blockquote, article, section';
          const parts = [];
          let lastBlk = null;
          try {
            const walker = document.createTreeWalker(rootNode, 4);
            let n;
            while ((n = walker.nextNode())) {
              const v = n.nodeValue;
              if (!v || !v.trim()) continue;
              const p = n.parentElement;
              if (!p || (skipChrome && composerBar && composerBar.contains(p)) || (p.closest && p.closest(skipSel))) continue;
              const blk = (p.closest && p.closest(blockSel)) || p;
              if (parts.length > 0 && blk !== lastBlk) parts.push('\n');
              parts.push(v.trim());
              lastBlk = blk;
            }
          } catch (_) {}
          return parts.join('').replace(/\n{3,}/g, '\n\n').trim();
        };
        const getNodeText = (el) => {
          if (!el) return '';
          const t = (el.innerText || '').trim();
          return t || extractCleanText(el, false);
        };
        const getSearchRoot = () => {
          for (const sel of (adapter.messageListSelectors || [])) {
            if (!sel || sel === 'main') continue;
            try {
              const el = chatCol.querySelector(sel);
              if (el && el.getBoundingClientRect().height > 10) return el;
            } catch (_) {}
          }
          return chatCol.querySelector('[data-testid="message-list"], [data-testid*="chat-messages" i], [data-testid*="message-feed" i]') || chatCol;
        };
        const collectBaseline = () => {
          const sRoot = getSearchRoot();
          const texts = [];
          const els = [];
          let list = [];
          try { list = sRoot.querySelectorAll(msgSelector); } catch (_) { list = sRoot.querySelectorAll(baseMsgSelector); }
          for (const el of list) {
            if (isExcludedContainer(el) || isMessageWrapper(el)) continue;
            if (!isVis(el, 20, 12)) continue;
            els.push(el);
            const txt = getNodeText(el);
            if (txt) texts.push(txt);
          }
          return { texts, els };
        };

        const baselineInfo = collectBaseline();
        const baselineBlocks = baselineInfo.texts;
        const baselineMainText = extractCleanText(getSearchRoot(), true);
        const normWs = (s) => (s || '').replace(/\s+/g, ' ').trim();
        const stripBaselineTail = (raw) => {
          let s = (raw || '').trim();
          for (let k = 0; k < 6; k++) {
            const next = s.replace(/(?:\r?\n|\s|^)(?:\d{1,2}:\d{2}|Muse|已阅读|已发送|已连接|空闲中|复制|Copy|消息|检查下载)$/i, '').trim();
            if (next === s) break;
            s = next;
          }
          return s;
        };
        const baselineCleanSet = new Set();
        for (const bt of baselineBlocks) { const c = stripBaselineTail(bt); if (c) baselineCleanSet.add(c); }
        for (const ln of baselineMainText.split(/\r?\n/)) { const c = stripBaselineTail(ln); if (c) baselineCleanSet.add(c); }
        const sRoot = getSearchRoot();
        const baselineDomEls = new WeakSet();
        try { for (const el of sRoot.querySelectorAll('*')) baselineDomEls.add(el); } catch (_) {}
        let lastBaselineEl = baselineInfo.els.length > 0 ? baselineInfo.els[baselineInfo.els.length - 1] : null;
        if (!lastBaselineEl && sRoot) {
          try {
            const allRootEls = Array.from(sRoot.querySelectorAll('*'));
            for (let i = allRootEls.length - 1; i >= 0; i--) {
              const el = allRootEls[i];
              if (!el || isExcludedContainer(el) || el.children.length > 0) continue;
              if (!isVis(el, 8, 8)) continue;
              if ((el.textContent || '').trim()) { lastBaselineEl = el; break; }
            }
          } catch (_) {}
        }
        const baselineMainNorm = normWs(baselineMainText);
        const baselineBlockNorms = baselineBlocks.map((bt) => normWs(stripBaselineTail(bt))).filter((s) => s.length >= 8);
        const lines = promptText.split('\n').map((l) => l.trim()).filter(Boolean);
        const isFooterLine = (l) => l.includes('不要复述上方方括号标题') || l.includes('不要重复上方协议标签') || l.includes('不要重复以上协议标签');
        const promptNeedle = (lines.length >= 2 && isFooterLine(lines[lines.length - 1]))
          ? lines[lines.length - 2]
          : (lines.length > 0 ? lines[lines.length - 1] : promptText.trim());
        const headCandidates = lines.filter((l) => !/^\[[^\]]{1,24}\]$/.test(l) && !isFooterLine(l));
        const headPick = headCandidates.find((l) => {
          const n40 = normWs(l).slice(0, 40);
          return n40 && (!baselineMainNorm || !baselineMainNorm.includes(n40));
        }) || headCandidates[0] || '';
        const promptHead = headPick.slice(0, 48);
        const endMarker = '（请直接回答「当前问题」，不要复述上方方括号标题）';
        const baselineMarkerCount = baselineMainText ? (baselineMainText.split(endMarker).length - 1) : 0;
        const baselineNeedleCount = (baselineMainText && promptNeedle) ? (baselineMainText.split(promptNeedle).length - 1) : 0;
        const baselineHeadCount = (baselineMainText && promptHead) ? (baselineMainText.split(promptHead).length - 1) : 0;
        // v6.1 busyRe trap fix: never scan document.body / reply prose
        // for busy words. A technical final answer routinely contains
        // 工作中/執行中/子代理/背景工作, and a body-wide count then stays
        // above baseline forever. Only explicit status phrases inside
        // status/composer chrome count, as a weak signal. Noun-like
        // generic words (子代理/背景工作/工作中/執行中 alone) are removed.
        const statusBusyRe = /^(?:Researching\s+\w+|Searching\s+for\b|正在搜索|正在搜尋|正在联网搜索|正在聯網搜尋|正在检索|正在檢索|正在读取|正在讀取|正在解析|正在加载|正在載入|正在生成|正在產生|正在处理|正在處理|正在执行|正在執行|仍在发送中|仍在傳送中|傳送中|送出中|正在傳送|正在送出|正在發送|努力思考中|努力工作中|工具调用中|工具呼叫中|Thinking|Working|Generating|Processing)[….\s]*$/i;
        const countStatusBusyWords = () => {
          const seen = new Set();
          let count = 0;
          const consider = (raw) => {
            for (const line of String(raw || '').split(/\r?\n/)) {
              const t = line.trim();
              if (!t || t.length > 64 || seen.has(t)) continue;
              seen.add(t);
              if (statusBusyRe.test(t)) count++;
            }
          };
          try {
            const statusEls = document.querySelectorAll('[role="status"], [aria-live="polite"], [aria-live="assertive"], [data-testid*="status" i], [data-testid*="thinking" i], [data-testid*="progress" i]');
            for (const el of statusEls) {
              if (el.closest && el.closest('nav, aside, header, footer, article, [data-message-author-role], [data-role], [class*="markdown" i], [class*="prose" i]')) continue;
              if (isVis(el, 8, 8)) consider(el.innerText || el.textContent || '');
            }
          } catch (_) {}
          if (composerBar) consider(composerBar.innerText || '');
          return count;
        };
        const baselineStatusBusyCount = countStatusBusyWords();
        // v6.3 send-retry dedupe: a stalled_retry re-runs this script
        // with the same jobId. Preserve the original baseline/job so a
        // retry can click send again without injecting a duplicate
        // prompt or resetting candidate/stable state.
        const existingJob = (window.__museGroupJobs && window.__museGroupJobs[jobId]) || null;
        const preserveExistingJob = Boolean(existingJob && existingJob.promptText === promptText);
        const composerValueNow = () => (composer.value || composer.innerText || '').trim();
        let skipInject = false;
        if (preserveExistingJob) {
          const curMainText = extractCleanText(getSearchRoot(), true);
          const countOf = (hay, needle) => needle ? (hay.split(needle).length - 1) : 0;
          const anchorAlreadyInDom =
            countOf(curMainText, endMarker) > (existingJob.baselineMarkerCount || 0)
            || (existingJob.promptNeedle && countOf(curMainText, existingJob.promptNeedle) > (existingJob.baselineNeedleCount || 0)
                && existingJob.promptHead && countOf(curMainText, existingJob.promptHead) > (existingJob.baselineHeadCount || 0));
          if (composerValueNow() === promptText.trim()) {
            skipInject = true; // prompt still in composer: only re-click send
          } else if (anchorAlreadyInDom) {
            return JSON.stringify({ ok: true, status: 'already_sent', stage: 'dedupe', error: '' });
          }
        }

        if (window.__museNet) { window.__museNet.esText = ''; window.__museNet.wsText = ''; }
        window.__museGroupJobs = window.__museGroupJobs || {};
        if (!preserveExistingJob && window.__museGroupJobs[jobId] && window.__museGroupJobs[jobId].observer) {
          try { window.__museGroupJobs[jobId].observer.disconnect(); } catch (_) {}
        }
        const jobRec = preserveExistingJob ? existingJob : {
          jobId, host, composerEl: composer,
          chatColRect: { left: colRect.left, right: colRect.right, width: colRect.width },
          promptText, promptNeedle, promptHead,
          baselineCount: baselineBlocks.length,
          baselineSet: new Set(baselineBlocks.map((t) => t.slice(0, 220))),
          baselineExact: new Set(baselineBlocks),
          baselineCleanSet,
          baselineEls: new Set(baselineInfo.els),
          baselineDomEls,
          lastBaselineEl,
          baselineMainText, baselineMainNorm, baselineBlockNorms,
          baselineLines: new Set(baselineMainText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)),
          baselineMarkerCount, baselineNeedleCount, baselineHeadCount, baselineStatusBusyCount,
          netStartSeq: (window.__museNet && window.__museNet.seq) || 0,
          netStartAt: Date.now(), startedAt: Date.now(), lastDomMutAt: Date.now(),
          observer: null, lastText: '', lastChangedAt: Date.now(), lockedThreadPath: '', startPath: location.pathname || '', startThreadId: (() => { const m = (location.pathname || '').match(/^\/(?:c|chat|thread|s)\/([^/]+)/); const id = m ? m[1] : ''; return /^(?:new|new-chat|new_chat|create|draft|undefined|null)$/i.test(id) ? '' : id; })()
        };
        try {
          if (!preserveExistingJob && typeof MutationObserver === 'function') {
            const obs = new MutationObserver(() => { jobRec.lastDomMutAt = Date.now(); });
            obs.observe(getSearchRoot(), { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-busy', 'class', 'data-state'] });
            jobRec.observer = obs;
          }
        } catch (_) {}
        window.__museGroupJobs[jobId] = jobRec;

        if (recoverOnly) {
          // v6.4 navigate-recovery: never inject/click again. Require the
          // prompt anchor in the reloaded bound thread; reset baseline to
          // empty so the already-rendered final after the anchor can be
          // sampled (anchor slicing excludes the prompt itself), and seed
          // the manager-preserved candidate.
          const recoverAnchorInDom = preserveExistingJob
            || baselineMarkerCount >= 1
            || (promptNeedle && baselineNeedleCount >= 1 && promptHead && baselineHeadCount >= 1);
          if (!recoverAnchorInDom) {
            delete window.__museGroupJobs[jobId];
            return JSON.stringify({ ok: false, status: 'recover_anchor_not_found', stage: 'dedupe', error: '導回後未確認本輪 prompt anchor' });
          }
          if (!preserveExistingJob) {
            jobRec.baselineCount = 0;
            jobRec.baselineSet = new Set();
            jobRec.baselineExact = new Set();
            jobRec.baselineCleanSet = new Set();
            jobRec.baselineEls = new Set();
            jobRec.baselineDomEls = new WeakSet();
            jobRec.lastBaselineEl = null;
            jobRec.baselineMainText = '';
            jobRec.baselineMainNorm = '';
            jobRec.baselineBlockNorms = [];
            jobRec.baselineLines = new Set();
            jobRec.baselineMarkerCount = 0;
            jobRec.baselineNeedleCount = 0;
            jobRec.baselineHeadCount = 0;
            jobRec.lastText = recoverLastText || '';
            jobRec.lastChangedAt = Date.now();
            jobRec.lockedThreadPath = /\/(?:c|chat|thread|s)\/(?:new|new-chat|new_chat|create|draft|undefined|null)(?:\/|$)/i.test(location.pathname || '') ? '' : (location.pathname || '');
          }
          return JSON.stringify({ ok: true, status: 'already_sent', stage: 'dedupe', error: '', recovered: true });
        }

        composer.focus({ preventScroll: true });
        let attachedImagesCount = 0;
        if (!skipInject && Array.isArray(attachments) && attachments.length > 0) {
          try {
            const dt = new DataTransfer();
            for (let ai = 0; ai < attachments.length && ai < 4; ai++) {
              try {
                const att = attachments[ai];
                if (!att || typeof att.dataUrl !== 'string' || !/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(att.dataUrl)) continue;
                const comma = att.dataUrl.indexOf(',');
                if (comma < 0) continue;
                const bstr = atob(att.dataUrl.slice(comma + 1));
                const u8 = new Uint8Array(bstr.length);
                for (let bi = 0; bi < bstr.length; bi++) u8[bi] = bstr.charCodeAt(bi);
                const mime = att.mimeType || 'image/png';
                const fname = att.name || ('image-' + (ai + 1) + '.png');
                dt.items.add(new File([u8], fname, { type: mime }));
              } catch (_) {}
            }
            if (dt.files && dt.files.length > 0) {
              attachedImagesCount = dt.files.length;
              const formScope = composer.closest('form') || composerBar || document;
              const fileInput = formScope.querySelector('input[type="file"]');
              if (fileInput) {
                try {
                  fileInput.files = dt.files;
                  fileInput.dispatchEvent(new Event('change', { bubbles: true }));
                } catch (_) {}
              } else {
                try {
                  const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt });
                  composer.dispatchEvent(ev);
                } catch (_) {}
              }
            }
          } catch (_) {}
        }
        if (skipInject) {
          // v6.3: prompt already in composer; do not rewrite it.
        } else if (composer.tagName === 'TEXTAREA' || composer.tagName === 'INPUT') {
          const tracker = composer._valueTracker;
          if (tracker && typeof tracker.setValue === 'function') { try { tracker.setValue(''); } catch (_) {} }
          const proto = composer.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          const desc = Object.getOwnPropertyDescriptor(proto, 'value');
          if (desc && typeof desc.set === 'function') desc.set.call(composer, promptText);
          else composer.value = promptText;
          try { composer.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: promptText })); } catch (_) {}
          composer.dispatchEvent(new Event('input', { bubbles: true }));
          composer.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
          try {
            const sel = window.getSelection();
            if (sel) {
              sel.removeAllRanges();
              const range = document.createRange();
              range.selectNodeContents(composer);
              sel.addRange(range);
            }
            document.execCommand('insertText', false, promptText);
          } catch (_) {}
          if ((composer.innerText || '').trim() !== promptText.trim()) {
            composer.textContent = promptText;
            try { composer.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: promptText })); } catch (_) {}
            try { composer.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: promptText })); } catch (_) { composer.dispatchEvent(new Event('input', { bubbles: true })); }
          }
        }

        const isUsableSendBtn = (b) => {
          if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
          if (!isVis(b, 16, 16)) return false;
          const label = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.getAttribute('data-testid') || '') + ' ' + (b.innerText || '')).trim().toLowerCase();
          if (/stop|停止|attach|upload|voice|mic|record|menu|上传|上傳|附件|附加|语音|語音|录音|錄音|听写|聽寫|dictat|模型/.test(label)) return false;
          return true;
        };
        const findSendBtn = (allowSvgFallback) => {
          const scopes = [];
          const form = composer.closest('form');
          if (form) scopes.push(form);
          let cur = composer.parentElement;
          for (let d = 0; cur && d < 6; d++) { if (!scopes.includes(cur)) scopes.push(cur); cur = cur.parentElement; }
          for (const sel of (adapter.sendButtonSelectors || [])) {
            if (!sel) continue;
            for (const scope of scopes) {
              try { for (const b of scope.querySelectorAll(sel)) { if (isUsableSendBtn(b)) return b; } } catch (_) {}
            }
            try { for (const b of document.querySelectorAll(sel)) { if (isUsableSendBtn(b)) return b; } } catch (_) {}
          }
          for (const scope of scopes) {
            for (const b of scope.querySelectorAll('button, [role="button"]')) {
              if (!isUsableSendBtn(b)) continue;
              const label = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.getAttribute('data-testid') || '') + ' ' + (b.innerText || '')).trim().toLowerCase();
              if (b.getAttribute('type') === 'submit' || /send|submit|发送|傳送|送出|發送|提交|提问|提問/.test(label)) return b;
            }
          }
          if (allowSvgFallback) {
            const near = composer.closest('form') || composer.parentElement?.parentElement || composer.parentElement;
            if (near) {
              const btns = Array.from(near.querySelectorAll('button, [role="button"]')).filter((b) => {
                if (!isUsableSendBtn(b)) return false;
                const label = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.getAttribute('data-testid') || '') + ' ' + (b.innerText || '')).trim().toLowerCase();
                if (/plus|add|新建|历史|歷史|新增/.test(label)) return false;
                return Boolean(b.querySelector('svg'));
              });
              if (btns.length > 0) return btns[btns.length - 1];
            }
          }
          return null;
        };
        const dispatchEnter = () => {
          try {
            composer.focus({ preventScroll: true });
            ['keydown', 'keypress', 'keyup'].forEach((evType) => {
              composer.dispatchEvent(new KeyboardEvent(evType, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
            });
          } catch (_) {}
        };

        const clickSendButton = (btn) => {
          try {
            const r = btn.getBoundingClientRect();
            const opts = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
            btn.dispatchEvent(new PointerEvent('pointerdown', opts));
            btn.dispatchEvent(new MouseEvent('mousedown', opts));
            btn.dispatchEvent(new PointerEvent('pointerup', opts));
            btn.dispatchEvent(new MouseEvent('mouseup', opts));
          } catch (_) {}
          btn.click();
        };
        let submitClicked = false;
        const trySubmit = (attempt) => {
          try {
            if (submitClicked) return;
            if (!onRequiredThread()) { submitClicked = true; return; }
            if (adapter.preferEnterSubmit && attempt === 0) {
              submitClicked = true;
              dispatchEnter();
              setTimeout(() => {
                try {
                  if (!onRequiredThread()) return;
                  const curBlocks = collectBaseline().texts;
                  const rem = (composer.value || composer.innerText || '').trim();
                  if (curBlocks.length <= baselineBlocks.length && rem.length >= Math.min(20, promptText.trim().length)) {
                    const sb = findSendBtn(true);
                    if (sb) clickSendButton(sb);
                  }
                } catch (_) {}
              }, 450);
              return;
            }
            const sendBtn = findSendBtn(attempt >= 8);
            if (sendBtn && !sendBtn.disabled && sendBtn.getAttribute('aria-disabled') !== 'true') {
              submitClicked = true;
              composer.focus({ preventScroll: true });
              clickSendButton(sendBtn);
              setTimeout(() => {
                try {
                  if (!onRequiredThread()) return;
                  const curBlocks = collectBaseline().texts;
                  const rem = (composer.value || composer.innerText || '').trim();
                  if (curBlocks.length <= baselineBlocks.length && rem.length >= Math.min(20, promptText.trim().length)) {
                    dispatchEnter();
                  }
                } catch (_) {}
              }, 450);
              return;
            }
            if (attempt < 40) { setTimeout(() => trySubmit(attempt + 1), 100); return; }
            submitClicked = true;
            dispatchEnter();
          } catch (_) {}
        };
        const submitDelay = attachedImagesCount > 0 ? 360 : 60;
        Promise.resolve().then(() => { setTimeout(() => trySubmit(0), submitDelay); });
        return JSON.stringify({ ok: true, status: skipInject ? 'resend_click' : 'sent', stage: skipInject ? 'send_click' : 'inject', error: '' });
      } catch (err) {
        return JSON.stringify({ ok: false, status: 'error', error: String(err && (err.message || err)) });
      }
    })();
"""#.replacingOccurrences(of: "__PAYLOAD__", with: payloadJson)
  }

  static func buildStopGroupWebViewJs(adapter: SiteAdapterConfig) -> String {
    let aJson = jsonString(adapter)
    return """
    (() => {
      try {
        const adapter = \(aJson);
        const isVis = (el) => {
          if (!el || !el.isConnected) return false;
          const r = el.getBoundingClientRect();
          if (r.width < 12 || r.height < 12) return false;
          try {
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return false;
          } catch (_) {}
          return true;
        };
        for (const sel of (adapter.stopButtonSelectors || [])) {
          if (!sel) continue;
          try {
            for (const b of document.querySelectorAll(sel)) {
              if (!b.disabled && isVis(b)) { b.click(); return JSON.stringify({ clicked: true }); }
            }
          } catch (_) {}
        }
        for (const b of document.querySelectorAll('button, [role="button"]')) {
          if (b.disabled || !isVis(b)) continue;
          const lbl = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.innerText || '')).trim().toLowerCase();
          if (/^(?:stop|停止|停止生成|中止|abort|cancel generation)$/.test(lbl) || /stop\\s+(?:generating|streaming|response)|停止生成/.test(lbl)) {
            b.click();
            return JSON.stringify({ clicked: true });
          }
        }
        return JSON.stringify({ clicked: false });
      } catch (_) {
        return JSON.stringify({ clicked: false });
      }
    })();
    """
  }

  static func buildGroupReturnToThreadJs(boundThreadUrl: String) -> String {
    let urlJson = jsonString(boundThreadUrl)
    return #"""
    (() => {
      const maskId = (id) => id ? (id.slice(0, 4) + '…' + id.slice(-2)) : '';
      try {
        const target = new URL(__URL__, location.href);
        const targetPath = target.pathname.replace(/\/+$/, '') || '/';
        const currentPath = location.pathname.replace(/\/+$/, '') || '/';
        const isPlaceholderThreadId = (id) => /^(?:new|new-chat|new_chat|create|draft|undefined|null)$/i.test(id || '');
        const threadIdFromPath = (path) => {
          const m = String(path || '').match(/^\/(?:c|chat|thread|s)\/([^/]+)/);
          if (!m) return '';
          let id = m[1];
          try { id = decodeURIComponent(m[1]); } catch (_) {}
          return isPlaceholderThreadId(id) ? '' : id;
        };
        const targetId = threadIdFromPath(targetPath);
        const currentId = threadIdFromPath(currentPath);
        const base = {
          currentThreadIdMasked: maskId(currentId),
          boundThreadIdMasked: maskId(targetId),
        };
        if (currentPath === targetPath || (targetId && currentId === targetId)) {
          return JSON.stringify({ ...base, ok: true, clicked: false, alreadyThere: true, drawerState: 'not_needed', returnResult: 'already_there' });
        }
        const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
        const labelOf = (el) => clean((el.innerText || '').split(/\r?\n/)[0] || '')
          || clean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
        const isVis = (el, minW = 14, minH = 14) => {
          if (!el || !el.isConnected) return false;
          const r = el.getBoundingClientRect();
          if (r.width < minW || r.height < minH) return false;
          try {
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return false;
          } catch (_) {}
          return true;
        };
        const clickEl = (el) => {
          const rect = el.getBoundingClientRect();
          const opts = { bubbles: true, cancelable: true, view: window,
            clientX: rect.width > 0 ? Math.round(rect.left + rect.width / 2) : 1,
            clientY: rect.height > 0 ? Math.round(rect.top + rect.height / 2) : 1, button: 0 };
          try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch (_) {}
          try {
            if (typeof PointerEvent === 'function') {
              el.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1 }));
            }
          } catch (_) {}
          try { el.dispatchEvent(new MouseEvent('mousedown', { ...opts, buttons: 1 })); } catch (_) {}
          try {
            if (typeof PointerEvent === 'function') {
              el.dispatchEvent(new PointerEvent('pointerup', { ...opts, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 0 }));
            }
          } catch (_) {}
          try { el.dispatchEvent(new MouseEvent('mouseup', { ...opts, buttons: 0 })); } catch (_) {}
          try { el.click(); } catch (_) {}
        };
        // v6.4: the bound-thread link often exists in the DOM while the
        // side-chat drawer is closed (rect ~0 / hidden). v6.3 required a
        // visible rect, so background return silently failed twice and
        // polling early-returned on url_mismatch for the whole turn.
        // Prefer a visible link, but click a hidden one too: the SPA
        // router handles the navigation either way, without a reload
        // that would destroy the poll job.
        let visibleLink = null;
        let hiddenLink = null;
        for (const a of document.querySelectorAll('a[href]')) {
          let u;
          try { u = new URL(a.getAttribute('href') || '', location.href); } catch (_) { continue; }
          if (u.origin !== location.origin) continue;
          const linkPath = u.pathname.replace(/\/+$/, '') || '/';
          if (linkPath !== targetPath && !(targetId && threadIdFromPath(linkPath) === targetId)) continue;
          if (isVis(a, 8, 8)) { visibleLink = a; break; }
          if (!hiddenLink) hiddenLink = a;
        }
        const link = visibleLink || hiddenLink;
        if (link) {
          clickEl(link);
          return JSON.stringify({ ...base, ok: true, clicked: true, alreadyThere: false,
            drawerState: visibleLink ? 'open' : 'closed_link_clicked',
            returnResult: visibleLink ? 'clicked_visible_link' : 'clicked_hidden_link' });
        }
        // No link in DOM at all: expand the side-chat drawer first
        // (副聊天室選項 / 副聊天室 / 聊天室), then the manager retries
        // this script shortly after. Never click 新副聊天室 (create) or
        // 主要聊天室 (main-chat navigation).
        const NEW_SIDE_RE = /^(?:(?:副聊天室|旁聊)\s*[+＋]|[+＋]\s*(?:副聊天室|旁聊)|(?:新建|建立|新增|开始|開始|发起|發起|开启|開啟|创建|創建|开|開)\s*新?(?:副聊天室|旁聊)|新(?:副聊天室|旁聊)|(?:new|create|start|open)\s+side\s+(?:chat|conversation|thread))\s*[+＋›>]?$/i;
        const DRAWER_ENTRIES = [
          { kind: 'side_chat_options', re: /^(?:副聊天室選項|副聊天室选项|旁聊選項|旁聊选项|side\s*chat\s*options?)$/i },
          { kind: 'side_chat_section', re: /^(?:副聊天室|旁聊|子对话|子對話|侧边对话|側邊對話|全部旁聊|全部副聊天室|Side\s*chats?|Side\s*threads?|Threads?)$/i },
          { kind: 'chat_section', re: /^(?:聊天室|聊天室選項|聊天室选项|Chats?)$/i },
        ];
        const clickables = Array.from(document.querySelectorAll('button, a, [role="button"], [role="tab"], [role="menuitem"], summary, div[tabindex="0"]'))
          .filter((el) => isVis(el, 16, 16) && !el.disabled && el.getAttribute('aria-disabled') !== 'true');
        if (clickables.some((el) => NEW_SIDE_RE.test(labelOf(el)))) {
          return JSON.stringify({ ...base, ok: false, clicked: false, alreadyThere: false,
            drawerState: 'open_no_link', returnResult: 'bound_thread_link_not_found',
            error: 'bound_thread_link_not_found' });
        }
        for (const entry of DRAWER_ENTRIES) {
          const btn = clickables.find((el) => entry.re.test(labelOf(el))
            || entry.re.test(clean(el.getAttribute('aria-label') || el.getAttribute('title') || '')));
          if (!btn) continue;
          if (btn.getAttribute('aria-expanded') === 'true') {
            return JSON.stringify({ ...base, ok: false, clicked: false, alreadyThere: false,
              drawerState: 'open_no_link', returnResult: 'bound_thread_link_not_found',
              error: 'bound_thread_link_not_found' });
          }
          clickEl(btn);
          return JSON.stringify({ ...base, ok: true, clicked: true, alreadyThere: false,
            drawerState: 'opening:' + entry.kind, returnResult: 'drawer_opened' });
        }
        return JSON.stringify({ ...base, ok: false, clicked: false, alreadyThere: false,
          drawerState: 'closed_no_entry', returnResult: 'bound_thread_link_not_found',
          error: 'bound_thread_link_not_found' });
      } catch (err) {
        return JSON.stringify({ ok: false, clicked: false, alreadyThere: false,
          drawerState: 'error', returnResult: 'error',
          error: String(err && (err.message || err)) });
      }
    })();
"""#.replacingOccurrences(of: "__URL__", with: urlJson)
  }

  static func buildGroupPollJs(adapter: SiteAdapterConfig, jobId: String, memberAlias: String = "", boundThreadUrl: String? = nil, expectedNewThread: Bool = false) -> String {
    let boundJson = boundThreadUrl.map { jsonString($0) } ?? "null"
    let payloadJson = "{\"adapter\":\(jsonString(adapter)),\"jobId\":\(jsonString(jobId)),\"memberAlias\":\(jsonString(memberAlias)),\"boundThreadUrl\":\(boundJson),\"expectedNewThread\":\(expectedNewThread ? "true" : "false")}"
    return #"""
    (() => {
      try {
        const __args = __PAYLOAD__;
        const adapter = __args.adapter;
        const jobId = __args.jobId;
        const memberAlias = (__args.memberAlias || '').trim();
        const job = window.__museGroupJobs && window.__museGroupJobs[jobId];
        if (!job) return JSON.stringify({ state: 'error', text: '', error: '页面已刷新或任务上下文已丢失' });

        // v6.1: lock polling to the bound dedicated thread. The account
        // WebView is shared with the user's manual browsing, so reading
        // whatever chat is currently displayed lets another chat replace
        // the group reply. On URL mismatch we preserve the last valid
        // candidate and never sample the other chat. Navigating back via
        // location.href would reload the page and destroy this job, so we
        // wait for the user/SPA to return; a long-stable preserved final
        // may still complete the turn (see mismatchDoneMs below).
        const normPath = (raw) => {
          try {
            const u = new URL(raw, location.href);
            return u.pathname.replace(/\/+$/, '') || '/';
          } catch (_) { return ''; }
        };
        const boundPath = __args.boundThreadUrl ? normPath(__args.boundThreadUrl) : '';
        const expectedPathRaw = boundPath || job.lockedThreadPath || '';
        const currentPath = normPath(location.href);
        // v6.2: compare by thread id, not exact SPA path. Aliases
        // (/thread/<id> vs /c/<id> vs /chat/<id> vs /s/<id>), trailing
        // slash, query/hash and percent-encoding are the same thread;
        // exact-path mismatch early-returned before the anchor check and
        // the final reply was never sampled.
        const isPlaceholderThreadId = (id) => /^(?:new|new-chat|new_chat|create|draft|undefined|null)$/i.test(id || '');
        const threadIdFromPath = (path) => {
          const m = String(path || '').match(/^\/(?:c|chat|thread|s)\/([^/]+)/);
          if (!m) return '';
          let id = m[1];
          try { id = decodeURIComponent(m[1]); } catch (_) {}
          return isPlaceholderThreadId(id) ? '' : id;
        };
        const expectedPath = threadIdFromPath(expectedPathRaw) ? expectedPathRaw : '';
        const expectedThreadId = threadIdFromPath(expectedPath);
        const currentThreadId = threadIdFromPath(currentPath);
        const rawUrlMatch = expectedPath
          ? (expectedThreadId
              ? currentThreadId === expectedThreadId
              : currentPath === expectedPath)
          : null;
        // Anchor precheck before any mismatch early return: a page that
        // provably contains this turn's prompt (marker/needle/head count
        // above baseline) is the dispatch thread even when the stored
        // binding was stale or aliased. This only reads prompt anchors,
        // never busy words from reply prose.
        const countOccurrences = (hay, needle) => {
          if (!hay || !needle) return 0;
          return hay.split(needle).length - 1;
        };
        let anchorPreconfirmed = false;
        let anchorPreEvidence = 'none';
        try {
          const endMarkerPre = '（请直接回答「当前问题」，不要复述上方方括号标题）';
          // Strict: the full end marker alone, or needle AND head
          // together. A sidebar chat title containing the question line
          // must not override the URL lock in another chat.
          // v6.4: also scan textContent (virtualised/hidden nodes that
          // innerText omits) and a whitespace-normalised copy (React may
          // re-wrap the prompt), so a rendered-but-unmeasured prompt in
          // the bound thread still overrides a stale binding. Counts are
          // compared per-source against the same baseline, never summed.
          const normWsPre = (t) => String(t || '').replace(/\s+/g, ' ');
          // v6.5: never scan the whole body. The unsent prompt in the
          // composer and sidebar chat titles contain the same anchor
          // text, so body-wide counts falsely proved delivery while
          // the UI still showed 仍在傳送中 and no new chat existed.
          // Only chat-column text outside chrome/composer counts, and
          // even that is medium evidence until a user-turn node or the
          // full end marker in the message column confirms delivery.
          const chatTextExcludingChrome = () => {
            const parts = [];
            try {
              const walker = document.createTreeWalker(document.body, 4);
              let n;
              while ((n = walker.nextNode())) {
                const v = n.nodeValue;
                if (!v || !v.trim()) continue;
                const el = n.parentElement;
                if (!el || (el.closest && el.closest('nav, aside, header, footer, form, button, a, textarea, input, [contenteditable="true"], [role="textbox"], script, style'))) continue;
                parts.push(v.trim());
              }
            } catch (_) {}
            return parts.join('\n');
          };
          const chatOnlyText = chatTextExcludingChrome();
          const sources = [chatOnlyText];
          for (const rawSrc of sources) {
            for (const src of [rawSrc, normWsPre(rawSrc)]) {
              const needle = normWsPre(job.promptNeedle || '');
              const head = normWsPre(job.promptHead || '');
              const srcNorm = src === rawSrc ? null : src;
              const hay = srcNorm || src;
              const ndl = srcNorm ? needle : (job.promptNeedle || '');
              const hd = srcNorm ? head : (job.promptHead || '');
              if (countOccurrences(hay, srcNorm ? normWsPre(endMarkerPre) : endMarkerPre) > (job.baselineMarkerCount || 0)) {
                anchorPreconfirmed = true;
                anchorPreEvidence = 'precheck_end_marker';
                break;
              }
              if (ndl && hd
                  && countOccurrences(hay, ndl) > (job.baselineNeedleCount || 0)
                  && countOccurrences(hay, hd) > (job.baselineHeadCount || 0)) {
                anchorPreconfirmed = true;
                anchorPreEvidence = 'precheck_needle_head';
                break;
              }
            }
            if (anchorPreconfirmed) break;
          }
        } catch (_) {}
        // v6.6 pollution guard: the end marker is generic text present
        // in every group prompt, so another dedicated chat the user
        // switched to also contains it. Anchor evidence may override
        // the URL lock only when no bound thread id is known yet
        // (fresh thread not captured); with a known bound id, a
        // different current thread id is always a mismatch and its
        // DOM must never replace the group candidate.
        const anchorOverride = rawUrlMatch === false && anchorPreEvidence === 'precheck_end_marker' && !expectedThreadId && !job.lastText && !job.boundProvenThreadId && !job.sampledThreadId;
        if (anchorOverride && currentThreadId) job.lockedThreadPath = currentPath;
        let urlMatch = anchorOverride ? true : rawUrlMatch;
        // v6.9: once a candidate was sampled from a thread, switching
        // to a different formal thread is a mismatch even if the
        // manager bound URL was never captured (expectedPath empty).
        const sampledThreadId = job.sampledThreadId || job.boundProvenThreadId || '';
        const switchedFromSampledThread = Boolean(sampledThreadId && currentThreadId && currentThreadId !== sampledThreadId);
        if (switchedFromSampledThread) urlMatch = false;
        const hashText = (txt) => {
          let h = 2166136261;
          const str = txt || '';
          for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
          return (h >>> 0).toString(16);
        };
        const maskThreadId = (id) => id ? (id.slice(0, 4) + '…' + id.slice(-2)) : '';
        const diagState = { stillUnsent: null, candidateAllowed: null, mismatchReason: '', generating: null, composerHasPrompt: null, anchorEvidence: anchorPreEvidence, userTurnFound: false, newThreadCreated: Boolean(currentThreadId && (!job.startThreadId || currentThreadId !== job.startThreadId)), statusTextKind: 'none', sendStage: 'poll', deliveryEvidence: 'none', pollutionGuard: anchorOverride ? 'anchor_override_no_bound_id' : 'thread_id_lock', candidateSourceThreadIdMasked: '', boundStale: false, captureRejectedReason: '', recoveryStage: 'none', blockedStreamingUpdate: false, assistantTurnPresent: false, sendingStatusMs: 0, lastCandidateProgressMs: 0 };
        const makeDiag = (signals, stableMs, anchorConfirmed) => ({
          urlMatch,
          urlMismatch: urlMatch === false,
          rawUrlMismatch: rawUrlMatch === false,
          anchorOverride,
          threadIdMatch: expectedThreadId ? currentThreadId === expectedThreadId : null,
          currentThreadIdMasked: maskThreadId(currentThreadId),
          boundThreadIdMasked: maskThreadId(expectedThreadId),
          // v6.7: WebView2's native wv.url() can stay on root `/`
          // after an SPA pushState into the new dedicated thread, so
          // manager-side capture reading only wv.url() never stored
          // bound_thread_url and the anti-pollution lock never armed.
          // Return the JS-side location for capture fallback; manager
          // strips these full-id fields from user-visible diag.
          locationHref: location.href,
          currentThreadUrl: currentThreadId ? (location.origin + currentPath) : '',
          jsThreadId: currentThreadId,
          anchorConfirmed: Boolean(anchorConfirmed),
          jsUrlMismatch: urlMatch === false,
          stillUnsent: diagState.stillUnsent,
          candidateAllowed: diagState.candidateAllowed,
          generating: diagState.generating,
          composerHasPrompt: diagState.composerHasPrompt,
          anchorEvidence: diagState.anchorEvidence,
          userTurnFound: diagState.userTurnFound,
          newThreadCreated: diagState.newThreadCreated,
          expectedNewThread: Boolean(__args.expectedNewThread),
          statusTextKind: diagState.statusTextKind,
          formalThreadPresent: Boolean(currentThreadId),
          mismatchReason: diagState.mismatchReason,
          signals: signals || [],
          stableMs: Math.round(stableMs || 0),
          candidateLength: (job.lastText || '').length,
          candidateHash: job.lastText ? hashText(job.lastText) : '',
          sendStage: diagState.sendStage,
          deliveryEvidence: diagState.deliveryEvidence,
          pollutionGuard: diagState.pollutionGuard,
          candidateSourceThreadIdMasked: diagState.candidateSourceThreadIdMasked || maskThreadId(expectedThreadId || currentThreadId),
          boundStale: Boolean(diagState.boundStale),
          captureRejectedReason: diagState.captureRejectedReason || '',
          recoveryStage: diagState.recoveryStage || 'none',
          blockedStreamingUpdate: Boolean(diagState.blockedStreamingUpdate),
          // v7.1 sending-stall diag: distinguishes a fake-generating
          // 仍在傳送中 stall (no assistant turn, no candidate progress
          // for the whole sending window) from true generation.
          assistantTurnPresent: Boolean(diagState.assistantTurnPresent),
          sendingStatusMs: Math.round(diagState.sendingStatusMs || (job.sendingStatusSince ? (Date.now() - job.sendingStatusSince) : 0)),
          lastCandidateProgressMs: Math.round(diagState.lastCandidateProgressMs || (job.lastCandidateProgressAt ? (Date.now() - job.lastCandidateProgressAt) : (Date.now() - (job.startedAt || Date.now())))),
        });
        // v6.8 stale-bound check: expected a fresh dedicated thread,
        // bound id differs from the current JS formal thread, and the
        // chat column contains prompt anchor text. Do not early-return
        // on weak precheck evidence alone (Anna diag only ever showed
        // precheck_end_marker); fall through to the full user-turn
        // detection below, which rebinds only on strong evidence and
        // otherwise returns the same mismatch diag without sampling.
        const expectedNewThreadArg = Boolean(__args.expectedNewThread);
        const boundStaleCheck = urlMatch === false && expectedNewThreadArg
          && Boolean(currentThreadId) && Boolean(expectedThreadId)
          && currentThreadId !== expectedThreadId && anchorPreconfirmed
          && !job.boundProvenThreadId && !job.sampledThreadId && !job.lastText;
        if (boundStaleCheck) {
          diagState.boundStale = true;
          diagState.recoveryStage = 'checking_current_thread_strong_anchor';
          diagState.pollutionGuard = 'stale_bound_checking_strong_anchor';
        }
        if (urlMatch === false && !boundStaleCheck) {
          // v6.4: explicit diag values on the mismatch path instead of
          // nulls, so a timeout diag shows the gate that blocked
          // sampling (candidateAllowed=false; stillUnsent was never
          // evaluated because this return precedes that check).
          diagState.candidateAllowed = false;
          diagState.stillUnsent = null;
          diagState.generating = null;
          diagState.composerHasPrompt = null;
          diagState.mismatchReason = 'url_mismatch_early_return';
          diagState.pollutionGuard = 'blocked_streaming_update';
          diagState.blockedStreamingUpdate = true;
          diagState.sendStage = 'poll_mismatch_preserve';
          diagState.candidateSourceThreadIdMasked = maskThreadId(expectedThreadId || sampledThreadId);
          const nowMs = Date.now();
          const stableMs = nowMs - (job.lastChangedAt || job.startedAt || nowMs);
          const diag = makeDiag(['url_mismatch'], stableMs, false);
          return JSON.stringify({ state: 'streaming', text: job.lastText || '', transient: true, error: '', diag });
        }

        const isVis = (el, minW = 16, minH = 12) => {
          if (!el || !el.isConnected) return false;
          const r = el.getBoundingClientRect();
          if (r.width < minW || r.height < minH) return false;
          let cur = el;
          for (let d = 0; cur && cur.nodeType === 1 && d < 8; d++) {
            try {
              const st = getComputedStyle(cur);
              if (st.display === 'none' || st.visibility === 'hidden') return false;
              const op = parseFloat(st.opacity);
              if (!Number.isNaN(op) && op < 0.05) return false;
            } catch (_) {}
            cur = cur.parentElement;
          }
          return true;
        };

        if (window.__museAutoApprove === true && typeof window.__museScanAutoApprove === 'function') {
          if (window.__museScanAutoApprove()) return JSON.stringify({ state: 'streaming', text: job.lastText || '' });
        }
        if ((typeof window.__museHasPendingApproval === 'function' && window.__museHasPendingApproval())
            || (typeof window.__museFindAuthPrompt === 'function' && window.__museFindAuthPrompt())) {
          return JSON.stringify({ state: 'needs_auth', text: job.lastText || '', error: '该账号触发授权确认，请前往原生页面点击允许后重试' });
        }

        const isInteractiveBtn = (b) => {
          if (!isVis(b, 12, 12) || b.disabled || b.getAttribute('aria-disabled') === 'true' || b.getAttribute('aria-hidden') === 'true') return false;
          try { if (getComputedStyle(b).pointerEvents === 'none') return false; } catch (_) {}
          return true;
        };
        const sendBtns = Array.from(document.querySelectorAll('button, [role="button"]')).filter((b) => {
          if (!isInteractiveBtn(b)) return false;
          const t = (b.innerText || b.getAttribute('aria-label') || b.getAttribute('title') || b.getAttribute('data-testid') || '').trim();
          return /^(发送|发送消息|傳送|傳送訊息|送出|Send|Send message)$/i.test(t);
        });
        const overlapsSendBtn = (el) => {
          if (!el || !sendBtns.length) return false;
          const r1 = el.getBoundingClientRect();
          return sendBtns.some((sb) => {
            if (sb === el) return false;
            const r2 = sb.getBoundingClientRect();
            return Math.abs(r1.top - r2.top) < 12 && Math.abs(r1.left - r2.left) < 12;
          });
        };

        const adapterStops = Array.isArray(adapter.stopButtonSelectors) ? adapter.stopButtonSelectors.filter(Boolean) : [];
        const baseStopSelector = 'button[aria-label*="Stop" i], button[aria-label*="停止"], button[data-testid*="stop" i]';
        const stopSelector = adapterStops.length ? adapterStops.join(', ') + ', ' + baseStopSelector : baseStopSelector;
        // v6.1: strong signals (a real stop control) may block done;
        // weak signals (status-chrome busy words, resident
        // spinner/progressbar, disabled composer) must not block forever.
        let strongGenerating = false;
        let weakGenerating = false;
        const genSignals = [];
        let stopEls = [];
        try { stopEls = document.querySelectorAll(stopSelector); } catch (_) { stopEls = document.querySelectorAll(baseStopSelector); }
        for (const sEl of stopEls) {
          if (sEl.closest && sEl.closest('nav, aside, header')) continue;
          if (!isInteractiveBtn(sEl) || overlapsSendBtn(sEl)) continue;
          strongGenerating = true; genSignals.push('stop_selector');
          break;
        }
        if (!strongGenerating) {
          for (const b of document.querySelectorAll('button, [role="button"]')) {
            if (!isInteractiveBtn(b) || overlapsSendBtn(b)) continue;
            const txt = (b.innerText || b.getAttribute('aria-label') || b.getAttribute('title') || '').trim();
            if (/^(停止|停止生成|停止產生|停止回覆|停止回應|取消生成|取消產生|Stop|Stop generating|Stop response)$/i.test(txt)) { strongGenerating = true; genSignals.push('stop_label'); break; }
          }
        }

        const resolveActiveComposer = () => {
          if (job.composerEl && job.composerEl.isConnected) return job.composerEl;
          for (const sel of (adapter.composerSelectors || [])) {
            if (!sel) continue;
            try {
              const list = Array.from(document.querySelectorAll(sel)).filter((el) => isVis(el, 80, 16));
              if (list.length > 0) { list.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom); return list[0]; }
            } catch (_) {}
          }
          const fb = Array.from(document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]')).filter((el) => isVis(el, 100, 16));
          fb.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
          return fb[0] || null;
        };
        const resolveChatColumn = (comp) => {
          const winH = window.innerHeight || document.documentElement.clientHeight || 800;
          if (comp && comp.isConnected) {
            let cur = comp.parentElement;
            while (cur && cur !== document.body && cur !== document.documentElement) {
              const r = cur.getBoundingClientRect();
              if (r.height >= winH * 0.5 && r.width >= 220) return cur;
              cur = cur.parentElement;
            }
          }
          return document.querySelector('main, [role="main"]') || document.body;
        };
        const resolveComposerBar = (comp, col) => {
          const winH = window.innerHeight || document.documentElement.clientHeight || 800;
          if (!comp || !comp.isConnected) return null;
          let bar = comp;
          let cur = comp.parentElement;
          while (cur && cur !== col && cur !== document.body) {
            const r = cur.getBoundingClientRect();
            if (r.height >= winH * 0.36) break;
            bar = cur;
            cur = cur.parentElement;
          }
          return bar;
        };

        const activeComposer = resolveActiveComposer();
        if (activeComposer) job.composerEl = activeComposer;
        const composerVal = activeComposer ? (activeComposer.value || activeComposer.innerText || '').trim() : '';
        const chatCol = resolveChatColumn(activeComposer);
        const composerBar = resolveComposerBar(activeComposer, chatCol);
        const colRect = (chatCol && chatCol !== document.body) ? chatCol.getBoundingClientRect() : (job.chatColRect || null);

        if (!strongGenerating && composerBar && composerVal === '') {
          for (const b of composerBar.querySelectorAll('button, [role="button"]')) {
            if (!isInteractiveBtn(b) || overlapsSendBtn(b)) continue;
            const rectSvg = b.querySelector('svg rect');
            if (rectSvg && !b.querySelector('svg path, svg circle, svg line, svg polyline, svg polygon')) {
              const rRect = rectSvg.getBoundingClientRect();
              const rw = parseFloat(rectSvg.getAttribute('width') || '0') || rRect.width;
              const rh = parseFloat(rectSvg.getAttribute('height') || '0') || rRect.height;
              if (rw >= 6 && rw <= 20 && rh >= 6 && Math.abs(rw - rh) <= 2) { strongGenerating = true; genSignals.push('composer_stop_icon'); break; }
            }
          }
        }

        // v6.1 busyRe trap fix: never scan document.body / reply prose
        // for busy words. A technical final answer routinely contains
        // 工作中/執行中/子代理/背景工作, and a body-wide count then stays
        // above baseline forever. Only explicit status phrases inside
        // status/composer chrome count, as a weak signal. Noun-like
        // generic words (子代理/背景工作/工作中/執行中 alone) are removed.
        const statusBusyRe = /^(?:Researching\s+\w+|Searching\s+for\b|正在搜索|正在搜尋|正在联网搜索|正在聯網搜尋|正在检索|正在檢索|正在读取|正在讀取|正在解析|正在加载|正在載入|正在生成|正在產生|正在处理|正在處理|正在执行|正在執行|仍在发送中|仍在傳送中|傳送中|送出中|正在傳送|正在送出|正在發送|努力思考中|努力工作中|工具调用中|工具呼叫中|Thinking|Working|Generating|Processing)[….\s]*$/i;
        const countStatusBusyWords = () => {
          const seen = new Set();
          let count = 0;
          const consider = (raw) => {
            for (const line of String(raw || '').split(/\r?\n/)) {
              const t = line.trim();
              if (!t || t.length > 64 || seen.has(t)) continue;
              seen.add(t);
              if (statusBusyRe.test(t)) count++;
            }
          };
          try {
            const statusEls = document.querySelectorAll('[role="status"], [aria-live="polite"], [aria-live="assertive"], [data-testid*="status" i], [data-testid*="thinking" i], [data-testid*="progress" i]');
            for (const el of statusEls) {
              if (el.closest && el.closest('nav, aside, header, footer, article, [data-message-author-role], [data-role], [class*="markdown" i], [class*="prose" i]')) continue;
              if (isVis(el, 8, 8)) consider(el.innerText || el.textContent || '');
            }
          } catch (_) {}
          if (composerBar) consider(composerBar.innerText || '');
          return count;
        };
        const curStatusBusyCount = countStatusBusyWords();
        if (curStatusBusyCount > (job.baselineStatusBusyCount || 0)) { weakGenerating = true; genSignals.push('status_busy_words'); }
        {
          const busyScopes = [chatCol, composerBar].filter(Boolean);
          for (const scope of busyScopes) {
            const busyEls = scope.querySelectorAll('[aria-busy="true"], [role="progressbar"], [data-testid*="loading" i], [data-testid*="spinner" i], [class*="spinner" i], [class*="loading" i]');
            for (const el of busyEls) {
              if (el.closest && el.closest('nav, aside, header, footer')) continue;
              if (isVis(el, 8, 8)) { weakGenerating = true; genSignals.push('aria_busy_or_spinner'); break; }
            }
            if (weakGenerating) break;
          }
        }
        if (activeComposer && (activeComposer.disabled || activeComposer.getAttribute('aria-disabled') === 'true' || activeComposer.getAttribute('aria-busy') === 'true')) {
          weakGenerating = true; genSignals.push('composer_busy');
        }

        const extraWords = Array.isArray(adapter.transientStatusWords) ? adapter.transientStatusWords.map((w) => String(w || '').trim()).filter(Boolean) : [];
        const extraIdleRe = /^(?:空闲中|已连接|已阅读|消息|检查下载|Idle|Connected|Muse)$/i;
        let statusBusy = false;
        let progressText = '';
        const isIdleOnlyStatus = (s) => /^(?:(?:Muse|空闲中|已连接|已阅读|消息|检查下载|Idle|Connected)[….\s]*)+$/i.test((s || '').trim());
        const isTransientStatusText = (s) => {
          const t = (s || '').trim();
          if (!t) return false;
          if (memberAlias && t.toLowerCase() === memberAlias.toLowerCase()) return true;
          if (extraWords.some((w) => t === w || t === ('Muse\n' + w))) return true;
          return /^(?:(?:Muse)[ \t\r\n]+(?:正在[\u4e00-\u9fa5]{1,10}|[\u4e00-\u9fa5]{1,8}中|已连接|已阅读|消息|Thinking|Warming\s*up|Sending|Working|Searching|Researching|Replying|Retrieving|Loading|Idle|Connected)[….\s]*|(?:Muse)[ \t\r\n]*|(?:正在预热|预热中|空闲中|已连接|连接中|正在连接|仍在发送中|发送中|仍在傳送中|傳送中|送出中|正在傳送|正在送出|正在發送|仍在發送中|努力工作中|工作中|努力思考中|正在思考|思考中|正在搜索|正在搜尋|正在搜索网页|正在搜尋網頁|正在联网搜索|正在聯網搜尋|搜索中|搜尋中|正在检索|正在檢索|检索中|檢索中|正在回复|正在回覆|回复中|回覆中|正在分析|分析中|正在查询|正在查詢|查询中|查詢中|正在处理|正在處理|处理中|處理中|正在生成|正在產生|生成中|產生中|正在准备|正在準備|准备中|準備中|加载中|載入中|执行中|執行中|正在执行|正在執行|待命中|已阅读|消息|检查下载|Thinking|Warming\s*up|Sending|Working|Searching|Researching|Replying|Retrieving|Loading|Idle|Connected)[….\s]*)+$/i.test(t);
        };
        const isPreambleProgressOnly = (txt) => {
          const s = (txt || '').trim();
          if (!s || s.length > 180) return false;
          const lines = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          if (lines.length === 0 || lines.length > 2) return false;
          const joined = lines.join(' ');
          if (/(?:成功了|完成了|已完成|結論是|结论是|答案是|結果是|结果是|可以|不行|是|否)[。！？.!?]?$/.test(joined) && joined.length <= 40) return false;
          if (/^-?\d+(?:[.,]\d+)?(?:\s*(?:元|%|秒|分鐘|分钟|小時|小时))?[。！？.!?]?$/.test(joined)) return false;
          const optAddr = '(?:(?:好的|收到|明白|了解|沒問題|没问题|好|行|OK|Okay|老闆|老板|大佬|指揮官|指挥官)[，,、:：\\s]+)?';
          const leadRe = new RegExp('^' + optAddr + '(?:我先|我來|我来|讓我先|让我先|先來|先来|我現在先|我现在先|我會先|我会先|馬上先|马上先)[^。！？!?]{2,120}(?:再|然後|然后|接著|接着|之後|之后|並|并|，|,)[^。！？!?]{2,100}[。！？.!?…]*$');
          const verbRe = new RegExp('^' + optAddr + '(?:我|讓我|让我)(?:現在|现在|馬上|马上)?(?:會先|会先|先|來|来|正在)(?:對照|对照|查看|檢查|检查|確認|确认|分析|整理|搜尋|搜索|查詢|查询|讀取|读取|閱讀|阅读|處理|处理|核對|核对|覆核|複核|復核|復查|复查|核查|審查|审查|研究|比較|比较|比對|比对|盤點|盘点|梳理|查證|查证|驗證|验证|翻查|排查|調閱|调阅|檢視|检视|逐條|逐条|拉取)[^。！？!?]{1,140}[。！？.!?…]*$');
          return leadRe.test(joined)
            || verbRe.test(joined)
            || /^(?:(?:Sure|Got it|Understood|Okay|OK|Boss)[,:\s]+)?(?:Let me first|I'll first|I will first|First,? let me|I'm going to first|Let me check|Let me verify|Let me review)\b[^.!?]{4,160}[.!?…]*$/i.test(joined);
        };
        const stripLeadingPreamble = (txt) => {
          const s = (txt || '').trim();
          const lines = s.split(/\r?\n/);
          if (lines.length < 2) return s;
          const first = (lines[0] || '').trim();
          const rest = lines.slice(1).join('\n').trim();
          return (rest.length >= 40 && isPreambleProgressOnly(first)) ? rest : s;
        };
        const isTransientProgressOnly = (txt) => {
          const s = (txt || '').trim();
          if (!s) return false;
          if (isTransientStatusText(s)) return !isIdleOnlyStatus(s) && (!memberAlias || s.toLowerCase() !== memberAlias.toLowerCase());
          if (isPreambleProgressOnly(s)) return true;
          const lines = s.split(/\r?\n/).map((l) => l.trim().replace(/[。….\s]+$/g, '')).filter(Boolean);
          if (lines.length === 0 || lines.length > 3 || s.length > 100) return false;
          return lines.every((l) =>
            /^(?:Muse)$/i.test(l)
            || (memberAlias && l.toLowerCase() === memberAlias.toLowerCase())
            || /^(?:正在|努力|准备|开始)[^\n。！？!?]{1,32}$/.test(l)
            || /^[\u4e00-\u9fa5A-Za-z0-9 _\-]{1,18}中$/.test(l)
            || /^(?:正在|努力|开始)?(?:搜索|联网搜索|检索|查询|思考|深度思考|分析|阅读|读取|读入|解析|打开|下载|提取|整合|合并|修订|完善|优化|确认|等待|接收|获取|拉取|同步|写入|保存|浏览|整理|生成|处理|准备|加载|连接|预热|调用|执行|工作|研究|检查|审阅|评审|核对|评估|起草|撰写|编写|规划|制定|综合|汇总|梳理|对比|查看|构思|草拟|校验|复核|总结)[^\n。！？!?]{0,30}$/.test(l)
            || /^(?:已(?:搜索|阅读|读取|检索|解析|接收|获取|加载|打开|提取|合并|整合|浏览|思考|检查|审阅|核对)[^\n。！？!?]{0,24})$/.test(l)
            || /^(?:Searching|Researching|Thinking|Analyzing|Reading|Browsing|Generating|Loading|Fetching|Parsing|Opening|Merging|Synthesizing|Processing|Preparing|Running|Calling|Executing|Working|Warming\s*up|Sending|Retrieving|Checking|Reviewing|Drafting|Writing|Planning|Summarizing|Verifying|Evaluating)\b[^\n.!?]{0,70}$/i.test(l)
          );
        };
        const escRe = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const cleanChrome = (txt) => {
          let s = (txt || '')
            .replace(/(\r?\n\s*(复制|Copy|Copy code|Regenerate|重新生成|重试|Retry|Share|分享|Edit|编辑|Like|Dislike)\s*)+$/gi, '')
            .trim();
          s = stripLeadingPreamble(s);
          if (isTransientProgressOnly(s)) { statusBusy = true; if (!progressText) progressText = s; return ''; }
          if (isTransientStatusText(s)) { if (!isIdleOnlyStatus(s) && !extraIdleRe.test(s)) statusBusy = true; return ''; }
          const leadStatusRe = /^(?:(?:Muse)\s*\r?\n+|(?:正在预热|预热中|空闲中|仍在发送中|发送中|仍在傳送中|傳送中|送出中|正在傳送|正在送出|正在發送|仍在發送中|正在搜索网页|正在联网搜索|正在搜索|搜索中|正在思考|思考中|读取中|解析中|处理中|生成中|正在[^\r\n。！？!?]{1,28}[。….]?|已(?:搜索|阅读|读取|检索|解析)[^\r\n]{0,20}[。….]?|Thinking[.\s]*|Searching[.\s]*|Reading[.\s]*|Thought for \d+s?)\s*\r?\n+)+/i;
          s = s.replace(leadStatusRe, '').trim();
          const tailRe = /(?:(?:Muse)[ \t\r\n]+(?:正在[\u4e00-\u9fa5]{1,10}|[\u4e00-\u9fa5]{1,8}中|已连接|已連結|已阅读|消息|Thinking|Warming\s*up|Sending|Working|Searching|Researching|Replying|Retrieving|Loading|Idle|Connected)(?:[ \t\r\n]+消息)?)+$|(?:\r?\n|\s|^)(?:Muse|已连接|已連結|连接中|正在连接|正在预热|预热中|空闲中|閒置|仍在发送中|发送中|仍在傳送中|傳送中|送出中|正在傳送|正在送出|正在發送|仍在發送中|努力工作中|工作中|努力思考中|正在思考|思考中|正在搜索|正在搜索网页|搜索中|正在检索|检索中|正在回复|回复中|正在分析|分析中|正在查询|查询中|正在处理|处理中|正在生成|生成中|正在准备|准备中|加载中|待命中|消息|检查下载|檢查下載|检查版本历史|檢查版本歷史|停止|发送|Sending|已阅读|附加文件|开始听写|添加附件|发送消息|留下心情|共享页面|更多选项|\d{1,2}:\d{2})$/i;
          for (let k = 0; k < 10; k++) {
            let next = s.replace(tailRe, '').trim();
            if (memberAlias) {
              const aliasRe = new RegExp('(?:\\r?\\n|^)\\s*' + escRe(memberAlias) + '\\s*$', 'i');
              next = next.replace(aliasRe, '').trim();
            }
            for (const ew of extraWords) {
              const ewRe = new RegExp('(?:\\r?\\n|\\s|^)(?:Muse\\s+)?' + escRe(ew) + '$', 'i');
              next = next.replace(ewRe, '').trim();
            }
            if (next === s) break;
            s = next;
          }
          if (isTransientProgressOnly(s)) { statusBusy = true; if (!progressText) progressText = s; return ''; }
          if (isTransientStatusText(s)) { if (!isIdleOnlyStatus(s) && !extraIdleRe.test(s)) statusBusy = true; return ''; }
          return s;
        };

        const normWs = (s) => (s || '').replace(/\s+/g, ' ').trim();
        const promptNorm = (job.promptText || '').trim();
        const promptNormWs = normWs(promptNorm);
        const isSameAsPrompt = (t) => {
          const s = (t || '').trim();
          if (!s || s === promptNorm) return true;
          const nt = normWs(s);
          if (nt.length >= 12 && promptNormWs.includes(nt)) return true;
          if (job.promptHead && s.includes(job.promptHead) && s.length <= promptNorm.length + 120) return true;
          if (promptNorm.startsWith('[阶段要求]') && s.startsWith('[阶段要求]') && s.length <= promptNorm.length + 120) return true;
          if (job.promptNeedle && s === job.promptNeedle && s.length <= promptNorm.length + 12) return true;
          if ((s.includes('不要复述上方方括号标题') || s.includes('不要重复上方协议标签') || s.includes('不要重复以上协议标签')) && (s.includes('[当前问题]') || s.includes('[用户问题]') || s.includes('[当前群聊发言]'))) return true;
          return false;
        };

        let scopedList = null;
        for (const sel of (adapter.messageListSelectors || [])) {
          if (!sel || sel === 'main') continue;
          try {
            const el = chatCol.querySelector(sel);
            if (el && el.getBoundingClientRect().height > 10) { scopedList = el; break; }
          } catch (_) {}
        }
        if (!scopedList) scopedList = chatCol.querySelector('[data-testid="message-list"], [data-testid*="chat-messages" i], [data-testid*="message-feed" i]');
        const searchRoot = scopedList || chatCol;
        const isOutOfColBounds = (el) => {
          if (!colRect || colRect.width < 120 || !el || !el.getBoundingClientRect) return false;
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) return false;
          return r.right < colRect.left - 16 || r.left > colRect.right + 16;
        };
        const isExcluded = (el) => Boolean((composerBar && composerBar.contains(el)) || (el.closest && el.closest('nav, aside, header, footer, form')) || isOutOfColBounds(el));
        const isMessageWrapper = (el) => {
          const tid = (el.getAttribute('data-testid') || '').toLowerCase();
          if (/list|container|scroll|wrapper|feed|history|timestamp|time|date|header|footer|avatar/.test(tid)) return true;
          const nested = el.querySelectorAll('[data-message-author-role], [data-role], [data-testid="message-bubble"], [data-testid="message-text"], article').length;
          return nested > 1;
        };
        const isShortUiRoleButton = (el) => {
          const rb = el && el.closest ? el.closest('[role="button"]') : null;
          if (!rb) return false;
          if (rb.querySelector && rb.querySelector('p, pre, table, li, blockquote')) return false;
          const txt = (rb.textContent || '').trim();
          return txt.length <= 80;
        };
        const extractCleanText = (rootNode, skipChrome) => {
          if (!rootNode) return '';
          const skipSel = skipChrome
            ? 'nav, aside, header, footer, form, button, script, style, time, svg, noscript, template, [hidden], [aria-hidden="true"]'
            : 'script, style, time, svg, noscript, template, [hidden], [aria-hidden="true"]';
          const blockSel = 'p, div, li, tr, h1, h2, h3, h4, h5, h6, pre, blockquote, article, section';
          const parts = [];
          let lastBlk = null, lastRow = null, lastCell = null;
          try {
            const walker = document.createTreeWalker(rootNode, 4);
            let n;
            while ((n = walker.nextNode())) {
              const v = n.nodeValue;
              if (!v || !v.trim()) continue;
              const p = n.parentElement;
              if (!p || (skipChrome && composerBar && composerBar.contains(p)) || (p.closest && p.closest(skipSel)) || (skipChrome && isShortUiRoleButton(p))) continue;
              if (skipChrome && isOutOfColBounds(p)) continue;
              const row = p.closest ? p.closest('tr') : null;
              const cell = p.closest ? p.closest('td, th') : null;
              const blk = (p.closest && p.closest(blockSel)) || p;
              if (parts.length > 0) {
                if (row && row === lastRow && cell && cell !== lastCell) parts.push(' | ');
                else if (blk !== lastBlk) parts.push('\n');
              }
              parts.push(v.trim());
              lastBlk = blk; lastRow = row; lastCell = cell;
            }
          } catch (_) {}
          return parts.join('').replace(/\n{3,}/g, '\n\n').trim();
        };
        const getNodeText = (el) => {
          if (!el) return '';
          if (el.querySelector && el.querySelector('table, tr')) return extractCleanText(el, false);
          const t = (el.innerText || '').trim();
          return t || extractCleanText(el, false);
        };
        const stripTailLite = (raw) => {
          let s = (raw || '').trim();
          for (let k = 0; k < 6; k++) {
            const next = s.replace(/(?:\r?\n|\s|^)(?:\d{1,2}:\d{2}|Muse|已阅读|已发送|已连接|空闲中|复制|Copy|消息|检查下载)$/i, '').trim();
            if (next === s) break;
            s = next;
          }
          return s;
        };
        const isOldBaselineText = (t) => {
          const raw = (t || '').trim();
          if (!raw) return true;
          const stripped = stripTailLite(raw);
          const nt = normWs(stripped);
          if (!nt) return true;
          if (job.baselineExact && (job.baselineExact.has(raw) || job.baselineExact.has(stripped))) return true;
          if (job.baselineCleanSet && (job.baselineCleanSet.has(raw) || job.baselineCleanSet.has(stripped))) return true;
          if (job.baselineLines && (job.baselineLines.has(raw) || job.baselineLines.has(stripped))) return true;
          if (nt.length >= 4 && job.baselineMainNorm && job.baselineMainNorm.includes(nt)) return true;
          if (nt.length >= 60 && job.baselineMainNorm) {
            const head48 = nt.slice(0, 48), tail48 = nt.slice(-48);
            if (job.baselineMainNorm.includes(head48) && job.baselineMainNorm.includes(tail48)) return true;
            const tLines = stripped.split(/\r?\n/).map((l) => normWs(l)).filter((l) => l.length >= 12);
            if (tLines.length >= 3) {
              let hits = 0;
              for (const ln of tLines) { if (job.baselineMainNorm.includes(ln)) hits++; }
              if (hits / tLines.length >= 0.7) return true;
            }
          }
          if (nt.length >= 24 && Array.isArray(job.baselineBlockNorms)) {
            for (const b of job.baselineBlockNorms) {
              if (b.includes(nt) || (nt.includes(b) && b.length >= nt.length * 0.75)) return true;
            }
          }
          return false;
        };
        const isBaselineNode = (el) => Boolean(el && job.baselineDomEls && job.baselineDomEls.has(el));
        const isAfterLastBaseline = (el) => Boolean(
          el && job.lastBaselineEl && job.lastBaselineEl.isConnected
          && el !== job.lastBaselineEl && !el.contains(job.lastBaselineEl) && !job.lastBaselineEl.contains(el)
          && (job.lastBaselineEl.compareDocumentPosition(el) & 4)
        );

        const adapterAsst = Array.isArray(adapter.assistantMessageSelectors) ? adapter.assistantMessageSelectors.filter(Boolean) : [];
        const baseMsgSelector = '[data-message-author-role], [data-role], [data-testid="message-bubble"], [data-testid="message-text"], [data-testid*="assistant" i], [data-testid*="response" i], [data-testid*="turn" i], article, [class*="markdown" i], [class*="prose" i]';
        const allNodesSelector = adapterAsst.length ? adapterAsst.join(', ') + ', ' + baseMsgSelector : baseMsgSelector;
        let rawNodeList = [];
        try { rawNodeList = Array.from(searchRoot.querySelectorAll(allNodesSelector)); } catch (_) { rawNodeList = Array.from(searchRoot.querySelectorAll(baseMsgSelector)); }
        const allNodes = rawNodeList.filter((el) => !isExcluded(el) && !isMessageWrapper(el) && isVis(el, 20, 12));

        const fullMain = extractCleanText(searchRoot, true);
        const endMarker = '（请直接回答「当前问题」，不要复述上方方括号标题）';
        const markerIdx = fullMain.lastIndexOf(endMarker);
        const needleIdx = job.promptNeedle ? fullMain.lastIndexOf(job.promptNeedle) : -1;
        const curMarkerCount = fullMain ? (fullMain.split(endMarker).length - 1) : 0;
        const curNeedleCount = (fullMain && job.promptNeedle) ? (fullMain.split(job.promptNeedle).length - 1) : 0;
        const curHeadCount = (fullMain && job.promptHead) ? (fullMain.split(job.promptHead).length - 1) : 0;
        const hasNewMarker = curMarkerCount > (job.baselineMarkerCount || 0);
        const hasNewNeedle = curNeedleCount > (job.baselineNeedleCount || 0);
        const hasNewHead = curHeadCount > (job.baselineHeadCount || 0);
        const hasNewUserTurn = hasNewMarker || hasNewNeedle || hasNewHead;

        let userIdx = -1;
        let userTurnSigMatch = false;
        const needleFull = job.promptNeedle || '';
        const needlePrefix = needleFull.length > 24 ? needleFull.slice(0, 24) : needleFull;
        const headFull = job.promptHead || '';
        const headPrefix = headFull.length > 24 ? headFull.slice(0, 24) : headFull;
        const matchesPromptSig = (txt) => Boolean(
          txt && (
            (needleFull && txt.includes(needleFull))
            || (needlePrefix.length >= 6 && txt.includes(needlePrefix))
            || (headFull && txt.includes(headFull))
            || (headPrefix.length >= 8 && txt.includes(headPrefix))
          )
        );
        if (needlePrefix || headPrefix || hasNewMarker) {
          for (let i = allNodes.length - 1; i >= 0; i--) {
            const el = allNodes[i];
            const rawT = getNodeText(el);
            if (!rawT) continue;
            if (isBaselineNode(el) && (!hasNewUserTurn || isOldBaselineText(rawT))) continue;
            if (matchesPromptSig(rawT) || (hasNewMarker && !isBaselineNode(el) && rawT.includes(endMarker))) { userIdx = i; userTurnSigMatch = matchesPromptSig(rawT); break; }
          }
        }
        let userAnchorEl = userIdx >= 0 ? allNodes[userIdx] : null;
        if (!userAnchorEl && (needlePrefix || headPrefix || hasNewMarker)) {
          try {
            const walker = document.createTreeWalker(searchRoot, 4);
            let tNode;
            while ((tNode = walker.nextNode())) {
              const p = tNode.parentElement;
              if (!p || isExcluded(p)) continue;
              const v = (tNode.nodeValue || '').trim();
              if (!v) continue;
              if (isBaselineNode(p) && (!hasNewUserTurn || isOldBaselineText(v))) continue;
              if (matchesPromptSig(v) || (hasNewMarker && !isBaselineNode(p) && v.includes(endMarker))) { userAnchorEl = p; if (matchesPromptSig(v)) userTurnSigMatch = true; }
            }
          } catch (_) {}
        }

        let userTurnBox = userAnchorEl;
        if (userTurnBox) {
          const trivialSiblingRe = /^(?:\d{1,2}:\d{2}|👍|❤️|😂|🎉|复制|编辑|重试|Copy|Edit|Retry|已发送|已读)$/i;
          let cur = userTurnBox.parentElement;
          while (cur && cur !== searchRoot && cur !== chatCol && cur !== document.body) {
            if (composerBar && cur.contains(composerBar)) break;
            if (job.lastBaselineEl && job.lastBaselineEl.isConnected && cur.contains(job.lastBaselineEl)) break;
            const ct = (cur.innerText || '').trim();
            if (ct.length > promptNorm.length + 120) break;
            let hasAssistantSibling = false, seenBranch = false;
            for (const ch of cur.children) {
              if (ch === userTurnBox || ch.contains(userTurnBox)) { seenBranch = true; continue; }
              if (seenBranch) {
                const st = (ch.innerText || '').trim();
                if (st && !trivialSiblingRe.test(st)) { hasAssistantSibling = true; break; }
              }
            }
            if (hasAssistantSibling) break;
            userTurnBox = cur;
            cur = cur.parentElement;
          }
        }

        const extractAfterUserTurn = (rootNode, turnBox) => {
          if (!rootNode || !turnBox) return { text: '', hasFreshDom: false };
          const skipSel = 'nav, aside, header, footer, form, button, script, style, time, svg, noscript, template, [hidden], [aria-hidden="true"]';
          const blockSel = 'p, div, li, tr, h1, h2, h3, h4, h5, h6, pre, blockquote, article, section';
          const parts = [];
          let hasFreshDom = false, lastBlk = null, lastRow = null, lastCell = null;
          try {
            const walker = document.createTreeWalker(rootNode, 4);
            let n;
            while ((n = walker.nextNode())) {
              const v = n.nodeValue;
              if (!v || !v.trim()) continue;
              const p = n.parentElement;
              if (!p || (composerBar && composerBar.contains(p)) || (p.closest && p.closest(skipSel)) || isShortUiRoleButton(p)) continue;
              if (turnBox === p || turnBox.contains(p) || (turnBox.compareDocumentPosition(p) & 4) === 0) continue;
              if (isBaselineNode(p) && job.lastBaselineEl && job.lastBaselineEl.isConnected && (job.lastBaselineEl.compareDocumentPosition(p) & 4) === 0) continue;
              if (isOutOfColBounds(p) || !isVis(p, 1, 1)) continue;
              if (!isBaselineNode(p)) hasFreshDom = true;
              const row = p.closest ? p.closest('tr') : null;
              const cell = p.closest ? p.closest('td, th') : null;
              const blk = (p.closest && p.closest(blockSel)) || p;
              if (parts.length > 0) {
                if (row && row === lastRow && cell && cell !== lastCell) parts.push(' | ');
                else if (blk !== lastBlk) parts.push('\n');
              }
              parts.push(v.trim());
              lastBlk = blk; lastRow = row; lastCell = cell;
            }
          } catch (_) {}
          return { text: parts.join('').replace(/\n{3,}/g, '\n\n').trim(), hasFreshDom };
        };

        const isBeforeUserAnchor = (el) => {
          const ref = userTurnBox || userAnchorEl;
          if (!ref || !el) return false;
          if (el === ref || el.contains(ref) || ref.contains(el)) return true;
          return (ref.compareDocumentPosition(el) & 4) === 0;
        };

        const confirmedNewTurn = Boolean(userTurnBox) && (!isBaselineNode(userTurnBox) || hasNewUserTurn);
        // v6.5 evidence grading: only a new user-turn DOM node or the
        // full end marker inside the message column proves delivery.
        // Sidebar titles, composer text and needle/head question lines
        // do not; they produced anchorConfirmed=true while Anna's
        // message still showed 仍在傳送中 and no new chat existed.
        const anchorConfirmed = confirmedNewTurn || hasNewMarker;
        const anchorEvidence = confirmedNewTurn
          ? 'user_turn'
          : hasNewMarker
            ? 'end_marker'
            : (hasNewNeedle || hasNewHead)
              ? 'needle_head'
              : anchorPreEvidence;
        diagState.anchorEvidence = anchorEvidence;
        diagState.userTurnFound = confirmedNewTurn;
        diagState.newThreadCreated = Boolean(currentThreadId && (!job.startThreadId || currentThreadId !== job.startThreadId));
        const composerHasPrompt = composerVal.length >= Math.min(20, promptNorm.length)
          && (composerVal === promptNorm || normWs(composerVal).includes(promptNormWs));
        const stillUnsent = !anchorConfirmed && composerHasPrompt;
        diagState.composerHasPrompt = composerHasPrompt;
        // v6.6 strong delivery: a new user turn in a formal thread
        // with the composer cleared proves the prompt was sent and
        // generation started, even if a residual 仍在傳送中 status
        // line is still visible. That status alone must never flip
        // stillUnsent back on or report a send-trigger error.
        // v7.0: right after sending from a fresh side chat the URL
        // still sits on the /thread/new placeholder (currentThreadId
        // empty by design) while the user turn is already in the DOM,
        // the composer is cleared and the stop control is lit. That
        // is delivered-and-generating, not unsent: requiring a formal
        // thread id here made stalled_retry rebuild/resend 3 times
        // and kill both members with stillUnsent_new_thread_not_created
        // before the SPA jumped to the real /thread/<id>.
        const currentRawThreadSegment = (() => {
          const m = String(currentPath || '').match(/^\/(?:c|chat|thread|s)\/([^/]+)/);
          if (!m) return '';
          try { return decodeURIComponent(m[1]); } catch (_) { return m[1]; }
        })();
        const onPlaceholderThreadPath = isPlaceholderThreadId(currentRawThreadSegment);
        const strongDelivery = confirmedNewTurn && !composerHasPrompt
          && (Boolean(currentThreadId) || strongGenerating || onPlaceholderThreadPath);
        diagState.deliveryEvidence = strongDelivery
          ? (currentThreadId ? 'user_turn_formal_thread' : 'strong_placeholder')
          : anchorConfirmed
            ? 'anchor'
            : 'none';
        diagState.sendStage = strongDelivery ? 'delivered_generating' : 'poll';

        const now = Date.now();
        const isAsyncAgent = Boolean(adapter.asyncAgent);
        const netState = window.__museNet;
        const apiPats = Array.isArray(adapter.chatApiPatterns) ? adapter.chatApiPatterns.map((p) => String(p || '').toLowerCase()).filter(Boolean) : [];
        const netEntries = (netState && Array.isArray(netState.entries)) ? netState.entries.filter((e) => e && e.id > (job.netStartSeq || 0)) : [];
        const relevantNet = netEntries.filter((e) => {
          const u = (e.url || '').toLowerCase();
          const patMatch = apiPats.length ? apiPats.some((p) => u.includes(p)) : false;
          return e.method === 'POST' || e.isStream || patMatch;
        });
        const poolNet = relevantNet.filter((e) => e.method === 'POST' || e.isStream);
        const activePostStream = poolNet.some((e) => (e.method === 'POST' || (e.isStream && !isAsyncAgent)) && !e.done && (now - (e.updatedAt || e.startedAt || 0)) < 12000);
        const activePushStream = !isAsyncAgent && Boolean(netState && ((netState.wsLastAt > (job.netStartAt || 0) && now - netState.wsLastAt < 4000) || (netState.esLastAt > (job.netStartAt || 0) && now - netState.esLastAt < 4000)));
        const netGenerating = activePostStream || activePushStream;

        let candidateText = '';
        // v6.1: only sample assistant content when this page is proven to
        // be the bound thread (URL match) or contains this turn's prompt
        // anchor. Without either, the displayed chat may be another chat
        // the user switched to; its assistant text must never replace the
        // group reply.
        // v6.6: anchor evidence in a *different* formal thread does
        // not allow sampling. The generic end marker / prompt text
        // also exists in other group dedicated chats; sampling there
        // is exactly the switch-chat pollution regression. Anchor
        // only counts when the thread id matches the bound id, or
        // no bound id is known yet.
        const anchorThreadOk = !expectedThreadId || currentThreadId === expectedThreadId;
        // v6.8: strong recovery evidence is a prompt-signature user
        // turn in the message column, or end marker + needle + head
        // all newly present. Generic end marker alone (present in
        // every group chat) and precheck evidence never rebind.
        const strongRecoveryEvidence = (confirmedNewTurn && userTurnSigMatch)
          || (hasNewMarker && hasNewNeedle && hasNewHead);
        const staleBoundRecovery = boundStaleCheck && strongRecoveryEvidence;
        if (staleBoundRecovery) {
          diagState.recoveryStage = 'rebind_current_js_thread';
          diagState.pollutionGuard = 'stale_bound_rebound_strong_anchor';
          diagState.captureRejectedReason = '';
          job.lockedThreadPath = currentPath;
          job.boundProvenThreadId = currentThreadId;
        }
        const candidateAllowed = urlMatch === true || staleBoundRecovery || ((anchorConfirmed || hasNewUserTurn) && anchorThreadOk);
        if (!candidateAllowed) { diagState.pollutionGuard = 'blocked_streaming_update'; diagState.blockedStreamingUpdate = true; }
        if (anchorConfirmed && anchorThreadOk && currentThreadId) {
          // Anchor-proven page wins over a stale locked path, but
          // never re-lock onto a different known thread.
          job.lockedThreadPath = currentPath;
          job.boundProvenThreadId = currentThreadId;
        }
        diagState.stillUnsent = stillUnsent;
        diagState.candidateAllowed = candidateAllowed;
        if (boundStaleCheck && !staleBoundRecovery) {
          // Current formal thread differs from bound but only weak
          // evidence ties it to this turn: preserve candidate, do
          // not sample, do not capture. Manager keeps waiting /
          // bounded-errors with this diag instead of navigating to
          // a stale bound that may not exist.
          diagState.candidateAllowed = false;
          diagState.stillUnsent = null;
          diagState.generating = null;
          diagState.composerHasPrompt = null;
          diagState.mismatchReason = 'url_mismatch_early_return';
          diagState.pollutionGuard = 'blocked_streaming_update';
          diagState.blockedStreamingUpdate = true;
          diagState.sendStage = 'poll_mismatch_preserve';
          diagState.captureRejectedReason = 'weak_anchor_evidence';
          diagState.recoveryStage = 'stale_bound_weak_evidence';
          diagState.candidateSourceThreadIdMasked = maskThreadId(expectedThreadId);
          const nowMs2 = Date.now();
          const stableMs2 = nowMs2 - (job.lastChangedAt || job.startedAt || nowMs2);
          const diag2 = makeDiag(['url_mismatch'], stableMs2, false);
          return JSON.stringify({ state: 'streaming', text: job.lastText || '', transient: true, error: '', diag: diag2 });
        }
        // v6.2: stillUnsent must not permanently block sampling. The
        // composer may retain the prompt text or the SPA may lag after
        // sending, while the final reply is already in the DOM. Sample
        // whenever the candidate gate allows it; baseline/old-text
        // filters below still reject pre-existing replies, and a truly
        // unsent prompt produces no fresh candidate.
        if (candidateAllowed) {
          if (confirmedNewTurn) {
            const afterRes = extractAfterUserTurn(searchRoot, userTurnBox);
            const afterDom = cleanChrome(afterRes.text);
            if (afterDom && !isSameAsPrompt(afterDom)) {
              if (!isOldBaselineText(afterDom) || (afterRes.hasFreshDom && afterDom.length <= 80)) candidateText = afterDom;
            }
          }

          if (!candidateText && (urlMatch === true || confirmedNewTurn || hasNewUserTurn || allNodes.length > (job.baselineCount || 0))) {
            const baseAsstSelector = '[data-message-author-role="assistant"], [data-role="assistant"], [data-testid*="assistant" i]';
            const assistantSelector = adapterAsst.length ? adapterAsst.join(', ') + ', ' + baseAsstSelector : baseAsstSelector;
            let rawAsstNodes = [];
            try { rawAsstNodes = Array.from(searchRoot.querySelectorAll(assistantSelector)); } catch (_) { rawAsstNodes = Array.from(searchRoot.querySelectorAll(baseAsstSelector)); }
            const assistantNodes = rawAsstNodes.filter((el) => !isExcluded(el) && !isMessageWrapper(el) && isVis(el, 20, 12));
            const collectedAsst = [];
            for (const node of assistantNodes) {
              if (isBeforeUserAnchor(node)) continue;
              if (job.baselineEls && job.baselineEls.has(node)) continue;
              if (isBaselineNode(node) && isOldBaselineText(cleanChrome(getNodeText(node)))) continue;
              if (!userTurnBox && job.lastBaselineEl && job.lastBaselineEl.isConnected && !isAfterLastBaseline(node)) continue;
              if (assistantNodes.some((other) => other !== node && other.contains(node))) continue;
              const t = cleanChrome(getNodeText(node));
              if (!t || isSameAsPrompt(t)) continue;
              const allowShortRepeat = confirmedNewTurn && !isBaselineNode(node) && t.length <= 80;
              if (!allowShortRepeat && isOldBaselineText(t)) continue;
              collectedAsst.push(t);
            }
            if (collectedAsst.length > 0) candidateText = userTurnBox ? collectedAsst.join('\n\n') : collectedAsst[collectedAsst.length - 1];
          }

          if (!candidateText && !userTurnBox && (urlMatch === true || hasNewUserTurn || allNodes.length > (job.baselineCount || 0))) {
            for (let i = allNodes.length - 1; i >= 0; i--) {
              if (urlMatch !== true && i < (job.baselineCount || 0)) continue;
              const el = allNodes[i];
              if (job.baselineEls && job.baselineEls.has(el)) continue;
              if (isBaselineNode(el)) continue;
              if (job.lastBaselineEl && job.lastBaselineEl.isConnected && !isAfterLastBaseline(el)) continue;
              if (el.getAttribute('data-message-author-role') === 'user' || el.getAttribute('data-role') === 'user') continue;
              const rawElText = getNodeText(el);
              if (!rawElText || matchesPromptSig(rawElText)) continue;
              if (job.baselineSet && job.baselineSet.has(rawElText.slice(0, 220))) continue;
              let t = rawElText;
              if (t.startsWith(promptNorm)) t = t.slice(promptNorm.length).trim();
              t = cleanChrome(t);
              if (!t || isSameAsPrompt(t) || isOldBaselineText(t)) continue;
              candidateText = t;
              break;
            }
          }

          if (!candidateText) {
            let sliceStart = -1;
            if ((hasNewMarker || urlMatch === true) && markerIdx >= 0) sliceStart = markerIdx + endMarker.length;
            else if ((hasNewNeedle || urlMatch === true) && needleIdx >= 0) sliceStart = needleIdx + job.promptNeedle.length;
            if (sliceStart >= 0) {
              const after = cleanChrome(fullMain.slice(sliceStart));
              if (after && !isSameAsPrompt(after) && !isOldBaselineText(after)) candidateText = after;
            }
          }

          if (!candidateText) {
            for (let i = poolNet.length - 1; i >= 0; i--) {
              const nt = cleanChrome((poolNet[i].text || '').trim());
              if (nt && !isSameAsPrompt(nt) && !isOldBaselineText(nt)) { candidateText = nt; break; }
            }
            if (!candidateText && netState && netState.esLastAt > (job.netStartAt || 0) && netState.esText) {
              const est = cleanChrome(netState.esText);
              if (est && !isSameAsPrompt(est) && !isOldBaselineText(est)) candidateText = est;
            }
          }
        }

        if (candidateText) diagState.candidateSourceThreadIdMasked = maskThreadId(currentThreadId);
        const cleanupJob = () => {
          if (job && job.observer) { try { job.observer.disconnect(); } catch (_) {} }
          delete window.__museGroupJobs[jobId];
        };

        if (statusBusy) { weakGenerating = true; genSignals.push('status_text'); }
        if (netGenerating) genSignals.push('network');
        const isGenerating = strongGenerating || weakGenerating || netGenerating;

        if (candidateText && currentThreadId) job.sampledThreadId = currentThreadId;
        if (candidateText && candidateText !== job.lastText) {
          job.lastText = candidateText;
          job.lastChangedAt = now;
          job.lastCandidateProgressAt = now;
        }
        diagState.lastCandidateProgressMs = job.lastCandidateProgressAt
          ? (now - job.lastCandidateProgressAt)
          : (now - (job.startedAt || now));
        // v7.1: an assistant turn after this prompt (even preamble /
        // transient-only, which cleanChrome hides from candidateText)
        // proves generation really started; its absence is required
        // before a sending status may be treated as a stall.
        diagState.assistantTurnPresent = Boolean(candidateText || job.lastText);
        if (!diagState.assistantTurnPresent && candidateAllowed && userTurnBox) {
          try {
            const baseAsstSelector2 = '[data-message-author-role="assistant"], [data-role="assistant"], [data-testid*="assistant" i]';
            const assistantSelector2 = adapterAsst.length ? adapterAsst.join(', ') + ', ' + baseAsstSelector2 : baseAsstSelector2;
            let rawAsst2 = [];
            try { rawAsst2 = Array.from(searchRoot.querySelectorAll(assistantSelector2)); } catch (_) { rawAsst2 = Array.from(searchRoot.querySelectorAll(baseAsstSelector2)); }
            for (const node of rawAsst2) {
              if (isExcluded(node) || isMessageWrapper(node) || !isVis(node, 20, 12)) continue;
              if (isBeforeUserAnchor(node)) continue;
              if (job.baselineEls && job.baselineEls.has(node)) continue;
              const t = getNodeText(node);
              if (!t || isSameAsPrompt(t)) continue;
              if (isBaselineNode(node) && isOldBaselineText(cleanChrome(t))) continue;
              diagState.assistantTurnPresent = true;
              break;
            }
          } catch (_) {}
        }

        const stableMs = now - (job.lastChangedAt || job.startedAt);
        const elapsedMs = now - job.startedAt;
        const recentDomMut = Boolean(job.lastDomMutAt && (now - job.lastDomMutAt) < (isAsyncAgent ? 2500 : 1200));
        if (recentDomMut) genSignals.push('dom_mutation');
        const effectiveGenerating = isGenerating || recentDomMut;
        diagState.generating = effectiveGenerating;

        const composerEnabled = Boolean(activeComposer && !activeComposer.disabled && activeComposer.getAttribute('aria-disabled') !== 'true' && activeComposer.getAttribute('aria-busy') !== 'true');
        const positiveIdle = !strongGenerating && !netGenerating && (sendBtns.length > 0 || composerEnabled);

        if (job.lastText) {
          const trimmedLines = job.lastText.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          const lastLine = trimmedLines.length ? trimmedLines[trimmedLines.length - 1] : '';
          const looksIncomplete =
            (job.lastText.length < 24 && !/[。！？.!?]$/.test(job.lastText))
            || /(?:[:：\-—*•]|^(?:#{1,6}\s+|\d+[.、]\s*)[^\n。！？.!?]{1,28})$/.test(lastLine);
          const neededStableMs = isAsyncAgent
            ? (looksIncomplete ? 15000 : (job.lastText.length < 80 ? 12000 : 6000))
            : (looksIncomplete ? 3600 : (job.lastText.length < 24 ? 1800 : 1400));
          // v7.2: require positive idle evidence before weak/strong escapes on
          // async agents so a >60s tool call after a short preamble never
          // finalizes prematurely; keep a 180s deadlock guard for real finals.
          const weakEscapeMs = isAsyncAgent
            ? Math.max(neededStableMs, job.lastText.length < 80 ? 20000 : 15000)
            : Math.max(neededStableMs + 3000, 4200);
          const strongEscapeMs = isAsyncAgent
            ? (job.lastText.length < 80 ? 60000 : 45000)
            : 22000;
          const deadlockEscapeMs = 180000;
          const diag = makeDiag(genSignals, stableMs, anchorConfirmed);
          const canFinishAsync =
            (!effectiveGenerating && (positiveIdle || !activeComposer) && stableMs >= neededStableMs)
            || (!strongGenerating && !netGenerating && positiveIdle && stableMs >= weakEscapeMs)
            || (!strongGenerating && !netGenerating && stableMs >= strongEscapeMs)
            || (stableMs >= deadlockEscapeMs && !recentDomMut && !netGenerating && job.lastText.length >= 80 && !isPreambleProgressOnly(job.lastText));
          const canFinishSync =
            (!effectiveGenerating && stableMs >= neededStableMs)
            || (!strongGenerating && stableMs >= weakEscapeMs)
            || stableMs >= strongEscapeMs;
          if (isAsyncAgent ? canFinishAsync : canFinishSync) {
            cleanupJob();
            return JSON.stringify({ state: 'done', text: job.lastText, error: '', diag });
          }
          return JSON.stringify({ state: 'streaming', text: job.lastText, transient: false, error: '', diag });
        }

        const okPost = [...relevantNet].reverse().find((e) => e.method === 'POST' && e.status >= 200 && e.status < 300);
        const fatalChatNet = [...relevantNet].reverse().find((e) => e.status === 401 || e.status === 403 || e.status === 429 || (e.method === 'POST' && e.status >= 400));
        if (!isGenerating && fatalChatNet && (now - (fatalChatNet.updatedAt || fatalChatNet.startedAt)) >= 2500) {
          cleanupJob();
          const msg = (fatalChatNet.status === 401 || fatalChatNet.status === 403)
            ? ('账号登录态已失效（HTTP ' + fatalChatNet.status + '），请前往该账号页面重新登录')
            : fatalChatNet.status === 429
              ? '触发站点限流（HTTP 429），请稍后点击重试'
              : ('接口返回异常（HTTP ' + fatalChatNet.status + (fatalChatNet.errorSnippet ? '：' + fatalChatNet.errorSnippet : '') + '）');
          return JSON.stringify({ state: 'error', text: '', error: msg, diag: makeDiag(genSignals, 0, anchorConfirmed) });
        }

        const sendingRe = /(?:仍在(?:发送|傳送|發送)中|(?:正在)?(?:傳送|送出|發送|发送)中|正在(?:傳送|送出|發送|发送))/;
        let sendingStatusText = Boolean(progressText && sendingRe.test(progressText));
        if (!sendingStatusText) {
          // The pending-message status may live on the user bubble or
          // composer chrome rather than in progressText; scan exact
          // status lines in the chat column (not reply prose).
          try {
            const walker = document.createTreeWalker(chatCol, 4);
            let n;
            while ((n = walker.nextNode())) {
              const v = (n.nodeValue || '').trim().replace(/[。….\s]+$/g, '');
              if (!v || v.length > 24) continue;
              const el = n.parentElement;
              if (!el || (el.closest && el.closest('nav, aside, header, footer, script, style, [class*="markdown" i], [class*="prose" i]'))) continue;
              if (activeComposer && activeComposer.contains(el)) continue;
              if (/^(?:仍在(?:发送|傳送|發送)中|(?:正在)?(?:傳送|送出|發送|发送)中|正在(?:傳送|送出|發送|发送))$/.test(v)) { sendingStatusText = true; break; }
            }
          } catch (_) {}
        }
        diagState.statusTextKind = sendingStatusText
          ? 'sending'
          : effectiveGenerating
            ? 'generating'
            : progressText
              ? 'progress'
              : 'none';
        // v7.1: strongDelivery used to suppress stalled_retry forever,
        // so a web-side 仍在傳送中 fake-generating stall (user turn in
        // DOM, composer cleared, stop/status/aria lit, candidate empty
        // for the full 270s) never recovered. Keep the first 45s of
        // strong-delivery protection, then treat a *continuous* sending
        // status with no candidate and no assistant turn as a suspected
        // stall and ask the manager to reconcile by reloading the bound
        // thread. Network activity only ever *excludes* the stall: for
        // async agents activePushStream is always false and a thinking
        // turn may have no active POST, so missing network alone must
        // never be the stall condition.
        if (sendingStatusText && strongDelivery && !candidateText && !job.lastText && !diagState.assistantTurnPresent) {
          if (!job.sendingStatusSince) job.sendingStatusSince = now;
        } else {
          job.sendingStatusSince = 0;
        }
        const sendingStatusMs = job.sendingStatusSince ? (now - job.sendingStatusSince) : 0;
        diagState.sendingStatusMs = sendingStatusMs;
        const sendingStallSuspected = strongDelivery && sendingStatusText
          && sendingStatusMs >= 45000
          && !candidateText && !job.lastText
          && !diagState.assistantTurnPresent
          && !netGenerating;
        if (sendingStallSuspected && !job.sendingStallReconcileRequested) {
          job.sendingStallReconcileRequested = true;
          diagState.sendStage = 'sending_stall_reconcile';
          diagState.recoveryStage = 'sending_stall_reconcile';
          diagState.stillUnsent = false;
          return JSON.stringify({ state: 'sending_stall_reconcile', text: '疑似卡在傳送中，正在確認…', transient: true, error: '', diag: makeDiag(genSignals, 0, anchorConfirmed) });
        }
        // A persistent sending status with no strong delivery proof
        // (or an expected new thread that never materialised) is a
        // genuine stall even when the composer was already cleared
        // into a pending bubble: diag stillUnsent must not say false
        // while the UI says 仍在傳送中.
        const expectedNewThread = Boolean(__args.expectedNewThread);
        // job.startThreadId may already be the freshly created
        // thread (baseline captured after creation), making
        // newThreadCreated=false even though the formal thread
        // exists and the user turn landed. Strong delivery therefore
        // also proves the expected new thread materialised.
        const newThreadMissing = expectedNewThread && !diagState.newThreadCreated && !strongDelivery;
        const stillUnsentEffective = !strongDelivery && !job.lastText && !candidateText
          && ((stillUnsent) || (sendingStatusText && (!anchorConfirmed || newThreadMissing)));
        if (stillUnsentEffective) diagState.sendStage = 'still_unsent';
        diagState.stillUnsent = stillUnsentEffective;
        const stuckStillSending = sendingStatusText && elapsedMs >= 15000;
        // v6.5 field case: anchorConfirmed=true, stillUnsent=false and
        // stop/status generating signals were present with candidate
        // still empty, yet the sending-status progress text alone
        // returned stalled_retry until the manager exhausted retries
        // and reported stage=stillUnsent. A delivered/generating turn
        // must keep polling for candidate/final. Retry only the true
        // unsent shape: prompt still in composer, no anchor, no
        // generating signal, and no candidate yet.
        // Weak status/spinner signals can be the sending status
        // itself, so they do not block a true composer stall; a real
        // stop control or active network stream does.
        const canStalledRetry = !strongDelivery && stillUnsentEffective
          && (!anchorConfirmed || newThreadMissing)
          && (!strongGenerating || newThreadMissing)
          && !netGenerating
          && !job.lastText;
        if (canStalledRetry && (stuckStillSending || elapsedMs >= 20000)) {
          // Do not cleanupJob: manager retries send with the same jobId
          // and the send script dedupes against this job's baseline.
          return JSON.stringify({ state: 'stalled_retry', text: '', error: '', stage: 'stillUnsent', diag: makeDiag(genSignals, 0, anchorConfirmed) });
        }

        if (!job.lastText && sendingStallSuspected) {
          progressText = '疑似卡在傳送中，正在確認…';
        } else if (!job.lastText && (strongDelivery || (anchorConfirmed && !newThreadMissing)) && effectiveGenerating && sendingStatusText) {
          progressText = '已送達，正在生成…';
        }
        if (isAsyncAgent && !job.lastText && !progressText && anchorConfirmed && elapsedMs >= 7000) {
          progressText = okPost ? ('已送达（HTTP ' + okPost.status + '），等待回复…') : '消息已发出，等待回复…';
        }

        const timedOut = stillUnsentEffective
          ? (elapsedMs >= 20000)
          : isAsyncAgent
            ? (elapsedMs >= 270000)
            : (!isGenerating && elapsedMs >= 65000);
        if (timedOut) {
          cleanupJob();
          const waitedSec = Math.round(elapsedMs / 1000);
          const msg = stillUnsentEffective
            ? '消息已填入但未能自动触发发送，请前往该账号页面检查输入框'
            : okPost
              ? ('消息已送达（已等待 ' + waitedSec + ' 秒），但未收到新回复，可前往该账号页查看或点击重试')
              : (!anchorConfirmed && !relevantNet.some((e) => e.method === 'POST'))
                ? '未检测到发送请求发出，请检查该账号登录或网络状态后重试'
                : ('发送后未检测到新回复（已等待 ' + waitedSec + ' 秒），可前往查看或点击重试');
          return JSON.stringify({ state: 'error', text: '', error: msg, diag: makeDiag(genSignals, 0, anchorConfirmed) });
        }

        return JSON.stringify({ state: 'streaming', text: progressText, transient: Boolean(progressText), error: '', diag: makeDiag(genSignals, 0, anchorConfirmed) });
      } catch (err) {
        return JSON.stringify({ state: 'error', text: '', error: String(err && (err.message || err)) });
      }
    })();
"""#.replacingOccurrences(of: "__PAYLOAD__", with: payloadJson)
  }

  static func buildInjectComposerJs(text: String, autoSubmit: Bool, expectedUrl: String = "") -> String {
    let tJson = jsonString(text)
    let uJson = jsonString(expectedUrl)
    return """
    (() => {
      try {
        const text = \(tJson);
        const expectedUrl = \(uJson);
        const normUrl = (raw) => {
          const s = String(raw || '').trim();
          if (!s) return '';
          try {
            const u = new URL(s);
            const p = u.pathname.replace(/\\/+$/, '') || '/';
            return (u.origin + p + u.search).toLowerCase();
          } catch (_) {
            return s.split('#')[0].replace(/\\/+$/, '').toLowerCase();
          }
        };
        const sameSession = () => !expectedUrl || normUrl(location.href) === normUrl(expectedUrl);
        if (!sameSession()) {
          return JSON.stringify({ ok: false, error: 'SESSION_MISMATCH', currentUrl: location.href });
        }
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
          const insertStr = cur ? ('\\n\\n' + text) : text;
          let inserted = false;
          try {
            const sel = window.getSelection();
            const range = document.createRange();
            range.selectNodeContents(el);
            range.collapse(false);
            if (sel) { sel.removeAllRanges(); sel.addRange(range); }
            inserted = document.execCommand('insertText', false, insertStr);
          } catch (_) {}
          if (!inserted || !(el.textContent || '').includes(text.slice(0, 24))) {
            el.textContent = cur ? (cur + '\\n\\n' + text) : text;
            try {
              el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: insertStr }));
            } catch (_) {
              el.dispatchEvent(new Event('input', { bubbles: true }));
            }
          }
        }
        const autoSubmit = \(autoSubmit ? "true" : "false");
        if (autoSubmit) {
          setTimeout(() => {
            if (!sameSession()) return;
            const btn = document.querySelector('button[aria-label*="发送"], button[aria-label*="傳送"], button[aria-label*="送出"], button[aria-label*="發送"], button[aria-label*="보내기"], button[title*="보내기"], button[aria-label*="전송"], button[title*="전송"], button[aria-label*="Send" i], button[type="submit"]');
            if (btn && !btn.disabled) btn.click();
          }, 120);
        }
        return JSON.stringify({ ok: true, pageUrl: location.href });
      } catch (err) {
        return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
      }
    })();
    """
  }

  static func buildSubmitComposerJs(expectedUrl: String = "") -> String {
    let uJson = jsonString(expectedUrl)
    return """
    (() => {
      try {
        const expectedUrl = \(uJson);
        const normUrl = (raw) => {
          const s = String(raw || '').trim();
          if (!s) return '';
          try {
            const u = new URL(s);
            const p = u.pathname.replace(/\\/+$/, '') || '/';
            return (u.origin + p + u.search).toLowerCase();
          } catch (_) {
            return s.split('#')[0].replace(/\\/+$/, '').toLowerCase();
          }
        };
        if (expectedUrl && normUrl(location.href) !== normUrl(expectedUrl)) {
          return JSON.stringify({ ok: false, error: 'SESSION_MISMATCH', currentUrl: location.href });
        }
        const btn = document.querySelector('button[aria-label*="发送"], button[aria-label*="傳送"], button[aria-label*="送出"], button[aria-label*="發送"], button[aria-label*="보내기"], button[title*="보내기"], button[aria-label*="전송"], button[title*="전송"], button[aria-label*="Send" i], button[type="submit"]');
        if (!btn || btn.disabled) {
          return JSON.stringify({ ok: false, error: '发送按钮不可用', pageUrl: location.href });
        }
        btn.click();
        return JSON.stringify({ ok: true, pageUrl: location.href });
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

  static let relayScrollEarlierJs: String = #"""
  (() => {
    try {
      const composers = Array.from(document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]'))
        .filter((el) => el.getBoundingClientRect().width >= 80)
        .sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
      const comp = composers[0] || null;
      const winH = window.innerHeight || document.documentElement.clientHeight || 800;
      let chatCol = document.querySelector('main, [role="main"]') || document.body;
      if (comp) {
        let cur = comp.parentElement;
        while (cur && cur !== document.body && cur !== document.documentElement) {
          const r = cur.getBoundingClientRect();
          if (r.height >= winH * 0.45 && r.width >= 220) { chatCol = cur; break; }
          cur = cur.parentElement;
        }
      }
      let best = null;
      let bestScore = 0;
      const all = [chatCol, ...Array.from(chatCol.querySelectorAll('div, section, main'))];
      for (const el of all) {
        if (comp && (el === comp || el.contains(comp) && el !== chatCol)) continue;
        const sh = el.scrollHeight || 0;
        const ch = el.clientHeight || 0;
        if (sh > ch + 24 && ch >= 160) {
          const st = getComputedStyle(el);
          if (/(auto|scroll|overlay)/.test(st.overflowY || st.overflow || '')) {
            const score = sh - ch + ch * 0.25;
            if (score > bestScore) { bestScore = score; best = el; }
          }
        }
      }
      if (best) {
        best.scrollTop = 0;
        best.dispatchEvent(new Event('scroll', { bubbles: true }));
        return JSON.stringify({ ok: true, scrolled: true, scrollHeight: best.scrollHeight });
      }
      window.scrollTo(0, 0);
      return JSON.stringify({ ok: true, scrolled: true, scrollHeight: document.documentElement.scrollHeight });
    } catch (err) {
      return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
    }
  })();
  """#

  static let relayReadChatJs: String = #"""
  (() => {
    try {
      const isLayoutVisible = (el, minW = 10, minH = 10) => {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        if (r.width < minW || r.height < minH) return false;
        let cur = el;
        for (let d = 0; cur && cur.nodeType === 1 && d < 6; d++) {
          try {
            const st = getComputedStyle(cur);
            if (st.display === 'none' || st.visibility === 'hidden') return false;
            const op = parseFloat(st.opacity);
            if (!Number.isNaN(op) && op < 0.05) return false;
          } catch (_) {}
          cur = cur.parentElement;
        }
        return true;
      };

      const composers = Array.from(document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]'))
        .filter((el) => isLayoutVisible(el, 80, 14))
        .sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
      const comp = composers[0] || null;
      const winH = window.innerHeight || document.documentElement.clientHeight || 800;

      let chatCol = document.querySelector('main, [role="main"]') || document.body;
      if (comp) {
        let cur = comp.parentElement;
        while (cur && cur !== document.body && cur !== document.documentElement) {
          const r = cur.getBoundingClientRect();
          if (r.height >= winH * 0.45 && r.width >= 220) { chatCol = cur; break; }
          cur = cur.parentElement;
        }
      }
      let composerBar = null;
      if (comp) {
        composerBar = comp;
        let cur = comp.parentElement;
        while (cur && cur !== chatCol && cur !== document.body) {
          const r = cur.getBoundingClientRect();
          if (r.height >= winH * 0.32) break;
          composerBar = cur;
          cur = cur.parentElement;
        }
      }

      const colRect = chatCol.getBoundingClientRect();
      const compTop = composerBar ? composerBar.getBoundingClientRect().top : (comp ? comp.getBoundingClientRect().top - 8 : winH + 9999);

      // Find the scrollable message feed inside chatCol (so scrolled-off history is still read!)
      let feedRoot = chatCol;
      let bestScrollScore = 0;
      for (const el of chatCol.querySelectorAll('div, section, ul, ol')) {
        if (composerBar && (el === composerBar || el.contains(composerBar))) continue;
        if (el.closest('nav, aside, header, footer, form')) continue;
        const r = el.getBoundingClientRect();
        if (r.width < colRect.width * 0.45 || r.height < 140) continue;
        const sh = el.scrollHeight || 0;
        const ch = el.clientHeight || 0;
        try {
          const st = getComputedStyle(el);
          if (sh > ch + 16 && /(auto|scroll|overlay)/.test(st.overflowY || st.overflow || '')) {
            const score = sh + r.width * 0.3;
            if (score > bestScrollScore) { bestScrollScore = score; feedRoot = el; }
          }
        } catch (_) {}
      }

      let isGenerating = false;
      const stopEls = document.querySelectorAll('button[aria-label*="Stop" i], button[aria-label*="停止"], button[data-testid*="stop" i]');
      for (const s of stopEls) {
        if (s.closest && s.closest('nav, aside, header')) continue;
        if (isLayoutVisible(s, 12, 12) && !s.disabled) { isGenerating = true; break; }
      }
      if (!isGenerating && typeof window.__museIsWorking === 'function' && window.__museIsWorking()) {
        isGenerating = true;
      }
      const hasPendingApproval = Boolean(
        (typeof window.__museHasPendingApproval === 'function' && window.__museHasPendingApproval()) ||
        (typeof window.__museFindAuthPrompt === 'function' && window.__museFindAuthPrompt())
      );
      let approvalDetail = '';
      if (hasPendingApproval) {
        try {
          const authBtn = (typeof window.__museFindAuthPrompt === 'function') ? window.__museFindAuthPrompt() : null;
          let box = authBtn ? (authBtn.closest('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog, [class*="permission" i], [class*="approval" i], [class*="confirm" i], [data-testid*="approval" i], [data-testid*="permission" i]') || authBtn.parentElement?.parentElement || authBtn.parentElement) : null;
          if (!box) {
            box = document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog, [class*="permission" i], [class*="approval" i], [data-testid*="approval" i], [data-testid*="permission" i]');
          }
          if (box) {
            const raw = (box.innerText || box.textContent || '').replace(/\s+/g, ' ').trim();
            approvalDetail = raw.slice(0, 220);
          }
        } catch (_) {}
      }

      const isOutOfColX = (r) => {
        if (!colRect || colRect.width < 120) return false;
        return r.right < colRect.left - 20 || r.left > colRect.right + 20;
      };
      const isExcluded = (el) => {
        if (!el || !el.isConnected) return true;
        if (composerBar && (el === composerBar || composerBar.contains(el) || el.contains(composerBar))) return true;
        if (comp && (el === comp || el.contains(comp) || comp.contains(el))) return true;
        if (el.closest && el.closest('nav, aside, header, footer, form, [role="navigation"], [role="banner"], [role="dialog"]')) return true;
        const r = el.getBoundingClientRect();
        if (isOutOfColX(r)) return true;
        // Skip fixed/sticky top bars inside chatCol
        if (r.top >= colRect.top - 4 && r.bottom <= colRect.top + 66 && r.height < 64 && r.width > colRect.width * 0.7) {
          try {
            const pos = getComputedStyle(el).position;
            if (pos === 'sticky' || pos === 'fixed') return true;
          } catch (_) {}
        }
        return false;
      };

      const CHROME_LINE_RE = /^(?:Muse|已阅读|已读|已发送|已送达|已连接|空闲中|连接中|正在连接|消息|发送|发送消息|停止|复制|Copy|Copy code|Regenerate|重新生成|重试|Retry|Share|分享|Edit|编辑|Like|Dislike|留下心情|回复|共享页面|更多选项|附加文件|开始听写|添加附件|检查下载|Spaces|设置|新建|新对话|New chat|Today|Yesterday|今天|昨天|\d{1,2}:\d{2}|(?:上午|下午|AM|PM)?\s*\d{1,2}:\d{2}|(?:\d{4}年)?\d{1,2}月\d{1,2}日(?:\s+\d{1,2}:\d{2})?|星期[一二三四五六日天](?:\s+\d{1,2}:\d{2})?)$/i;

      const extractCleanText = (rootNode) => {
        if (!rootNode) return '';
        const skipSel = 'nav, aside, header, footer, form, button, script, style, svg, noscript, template, [hidden], [aria-hidden="true"]';
        const blockSel = 'p, div, li, tr, h1, h2, h3, h4, h5, h6, pre, blockquote, article, section';
        const parts = [];
        let lastBlk = null, lastRow = null, lastCell = null;
        try {
          const walker = document.createTreeWalker(rootNode, 4);
          let n;
          while ((n = walker.nextNode())) {
            const v = n.nodeValue;
            if (!v || !v.trim()) continue;
            const p = n.parentElement;
            if (!p || (p.closest && p.closest(skipSel))) continue;
            if (composerBar && composerBar.contains(p)) continue;
            const row = p.closest ? p.closest('tr') : null;
            const cell = p.closest ? p.closest('td, th') : null;
            const blk = (p.closest && p.closest(blockSel)) || p;
            if (parts.length > 0) {
              if (row && row === lastRow && cell && cell !== lastCell) parts.push(' | ');
              else if (blk !== lastBlk) parts.push('\n');
            }
            parts.push(v.trim());
            lastBlk = blk; lastRow = row; lastCell = cell;
          }
        } catch (_) {}
        let raw = parts.join('').replace(/\n{3,}/g, '\n\n').trim();
        if (!raw) raw = (rootNode.innerText || '').trim();
        const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        while (lines.length && CHROME_LINE_RE.test(lines[0])) lines.shift();
        while (lines.length && CHROME_LINE_RE.test(lines[lines.length - 1])) lines.pop();
        return lines.join('\n').trim();
      };

      const mediaCache = (window.__museRelayMediaCache = window.__museRelayMediaCache || {});
      const cachePut = (k, v) => {
        const keys = Object.keys(mediaCache);
        if (keys.length >= 40) {
          for (let i = 0; i < keys.length - 39; i++) delete mediaCache[keys[i]];
        }
        mediaCache[k] = v;
      };
      let mediaInlineBudget = 360000;
      const snapshotElementToDataUrl = (el, maxSide = 560) => {
        try {
          const isVid = el.tagName === 'VIDEO';
          const sw = isVid ? el.videoWidth : el.naturalWidth;
          const sh = isVid ? el.videoHeight : el.naturalHeight;
          if (!sw || !sh) return '';
          const scale = Math.min(1, maxSide / Math.max(sw, sh));
          const cw = Math.max(1, Math.round(sw * scale));
          const ch = Math.max(1, Math.round(sh * scale));
          const c = document.createElement('canvas');
          c.width = cw; c.height = ch;
          const ctx = c.getContext('2d');
          if (!ctx) return '';
          ctx.drawImage(el, 0, 0, cw, ch);
          const d = c.toDataURL('image/jpeg', 0.76);
          if (d && d.startsWith('data:image/') && d.length < 130000) return d;
        } catch (_) {}
        return '';
      };

      const extractImages = (rootNode) => {
        const imgs = [];
        if (!rootNode || !rootNode.querySelectorAll) return imgs;
        const nodes = rootNode.tagName === 'IMG' ? [rootNode] : Array.from(rootNode.querySelectorAll('img'));
        for (const img of nodes) {
          if (img.closest && img.closest('form, [contenteditable], [class*="composer" i], [data-testid*="attachment" i], [data-testid*="upload" i]')) continue;
          const src = img.currentSrc || img.src || '';
          if (!src || (!src.startsWith('http') && !src.startsWith('data:image/') && !src.startsWith('blob:'))) continue;
          const r = img.getBoundingClientRect();
          const nw = img.naturalWidth || r.width || 0;
          const nh = img.naturalHeight || r.height || 0;
          // Exclude small circular avatars (<= 56px square)
          if (Math.max(r.width, nw) < 72 || Math.max(r.height, nh) < 56) continue;
          let finalSrc = '';
          if (src.startsWith('data:image/')) {
            if (src.length < 140000 && mediaInlineBudget >= src.length) {
              mediaInlineBudget -= src.length;
              finalSrc = src;
            }
          } else if (mediaCache[src]) {
            const cached = mediaCache[src];
            if (mediaInlineBudget >= cached.length) {
              mediaInlineBudget -= cached.length;
              finalSrc = cached;
            }
          } else if (img.complete && img.naturalWidth > 0 && mediaInlineBudget > 0) {
            const snap = snapshotElementToDataUrl(img, 560);
            if (snap && mediaInlineBudget >= snap.length) {
              cachePut(src, snap);
              mediaInlineBudget -= snap.length;
              finalSrc = snap;
            }
          }
          if (!finalSrc && src.startsWith('http')) finalSrc = src;
          if (finalSrc && !imgs.includes(finalSrc)) imgs.push(finalSrc);
          if (imgs.length >= 4) break;
        }
        return imgs;
      };

      const extractVideos = (rootNode) => {
        const vids = [];
        if (!rootNode || !rootNode.querySelectorAll) return vids;
        const nodes = rootNode.tagName === 'VIDEO' ? [rootNode] : Array.from(rootNode.querySelectorAll('video'));
        for (const v of nodes) {
          const r = v.getBoundingClientRect();
          if (Math.max(r.width, v.videoWidth || 0) < 64 || Math.max(r.height, v.videoHeight || 0) < 48) continue;
          const sourceEl = v.querySelector('source[src]');
          const rawSrc = v.currentSrc || v.src || (sourceEl && sourceEl.src) || '';
          const isBlob = rawSrc.startsWith('blob:');
          const safeUrl = rawSrc.startsWith('https://') || rawSrc.startsWith('http://') ? rawSrc : '';
          let poster = '';
          const cacheKey = 'vid:' + (rawSrc || v.poster || `${Math.round(r.width)}x${Math.round(r.height)}`);
          if (mediaCache[cacheKey]) {
            const cached = mediaCache[cacheKey];
            if (mediaInlineBudget >= cached.length) {
              mediaInlineBudget -= cached.length;
              poster = cached;
            }
          } else if (v.readyState >= 2 && v.videoWidth > 0 && mediaInlineBudget > 0) {
            const snap = snapshotElementToDataUrl(v, 520);
            if (snap && mediaInlineBudget >= snap.length) {
              cachePut(cacheKey, snap);
              mediaInlineBudget -= snap.length;
              poster = snap;
            }
          }
          if (!poster && v.poster && (v.poster.startsWith('https://') || v.poster.startsWith('http://'))) poster = v.poster;
          if (!safeUrl && !poster && !isBlob) continue;
          vids.push({ poster, url: safeUrl, isBlob });
          if (vids.length >= 2) break;
        }
        return vids;
      };

      const extractAudios = (rootNode) => {
        const audios = [];
        const seen = new Set();
        if (!rootNode || !rootNode.querySelectorAll) return audios;
        const nodes = rootNode.tagName === 'AUDIO' ? [rootNode] : Array.from(rootNode.querySelectorAll('audio'));
        for (const a of nodes) {
          const sourceEl = a.querySelector('source[src]');
          const rawSrc = a.currentSrc || a.src || (sourceEl && sourceEl.src) || '';
          if (!rawSrc || seen.has(rawSrc)) continue;
          const isHttps = rawSrc.startsWith('https://') || rawSrc.startsWith('http://');
          const isData = rawSrc.startsWith('data:audio/');
          const isBlob = rawSrc.startsWith('blob:');
          if (!isHttps && !isData && !isBlob) continue;
          seen.add(rawSrc);
          const dur = Number.isFinite(a.duration) && a.duration > 0 ? Math.round(a.duration) : 0;
          audios.push({ url: isHttps || isData ? rawSrc : '', durationSec: dur, isBlob });
          if (audios.length >= 2) break;
        }
        return audios;
      };

      const extractLinks = (rootNode) => {
        const links = [];
        const seen = new Set();
        if (!rootNode || !rootNode.querySelectorAll) return links;
        for (const a of rootNode.querySelectorAll('a[href]')) {
          if (a.closest && a.closest('nav, aside, header, footer')) continue;
          let href = a.getAttribute('href') || '';
          if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;
          try {
            const u = new URL(href, location.href);
            if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
            const host = u.hostname.toLowerCase();
            if ((host === 'muse.ai' || host.endsWith('.muse.ai')) && /^\/(?:$|c\/|chat\/|thread\/|s\/|settings|spaces|login)/.test(u.pathname)) continue;
            href = u.href;
          } catch (_) { continue; }
          if (seen.has(href)) continue;
          seen.add(href);
          const label = ((a.innerText || a.getAttribute('aria-label') || a.getAttribute('title') || '').replace(/\s+/g, ' ').trim() || href).slice(0, 80);
          links.push({ label, url: href });
          if (links.length >= 6) break;
        }
        return links;
      };

      const FILE_EXT_RE = /\b([A-Za-z0-9_\-\u4e00-\u9fff][A-Za-z0-9_\-\s.\u4e00-\u9fff]{0,80}\.(ovpn|pdf|docx?|xlsx?|pptx?|csv|txt|md|json|yaml|yml|xml|html?|css|js|ts|py|sh|zip|tar|gz|lpx|conf|ini|sql|mp3|wav|m4a|mp4|mov|webm|png|jpe?g|webp|gif))\b/i;
      const extractCards = (rootNode) => {
        const cards = [];
        const seen = new Set();
        if (!rootNode || !rootNode.querySelectorAll) return cards;
        // 1. Embedded Muse Space cards / links
        for (const a of rootNode.querySelectorAll('a[href*="/spaces/"], a[href*="/s/"], [data-testid*="space" i], [class*="space-card" i]')) {
          if (a.closest && a.closest('nav, aside, header, footer')) continue;
          if (!isLayoutVisible(a, 48, 24)) continue;
          let href = '';
          const anchor = a.tagName === 'A' ? a : a.querySelector('a[href]');
          if (anchor) {
            try {
              const u = new URL(anchor.getAttribute('href') || '', location.href);
              if (u.protocol === 'https:' || u.protocol === 'http:') href = u.href;
            } catch (_) {}
          }
          const lines = (a.innerText || a.getAttribute('aria-label') || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          const title = (lines[0] || 'Muse Space').slice(0, 72);
          const subtitle = lines.slice(1).join(' · ').slice(0, 96);
          const key = 'space:' + (href || title);
          if (seen.has(key)) continue;
          seen.add(key);
          cards.push({ kind: 'space', title, subtitle, badge: 'Space', href });
          if (cards.length >= 6) return cards;
        }
        // 2. Document / File / Presentation cards (e.g. .ovpn, .pdf, .js, .md)
        const fileSel = '[class*="presentation-file" i], [data-testid*="file" i], [data-testid*="document" i], [data-testid*="artifact" i], a[download], [role="button"], button, div';
        for (const el of rootNode.querySelectorAll(fileSel)) {
          if (el.closest && el.closest('nav, aside, header, footer, form, pre, code')) continue;
          const isExplicit = el.matches('[class*="presentation-file" i], [data-testid*="file" i], [data-testid*="document" i], [data-testid*="artifact" i], a[download]');
          if (!isExplicit) {
            const r = el.getBoundingClientRect();
            if (r.width < 110 || r.width > 560 || r.height < 34 || r.height > 150) continue;
          }
          if (!isLayoutVisible(el, 60, 28)) continue;
          const rawTxt = (el.innerText || el.getAttribute('download') || '').trim();
          if (!rawTxt || rawTxt.length > 260) continue;
          const m = rawTxt.match(FILE_EXT_RE);
          if (!m && !isExplicit) continue;
          const title = (m ? m[1] : rawTxt.split(/\r?\n/)[0]).trim().slice(0, 80);
          const badge = m ? m[2].toUpperCase() : 'FILE';
          const key = 'file:' + title.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          let href = '';
          const anchor = el.tagName === 'A' ? el : el.querySelector('a[href]');
          if (anchor) {
            const h = anchor.getAttribute('href') || '';
            if (h.startsWith('https://') || h.startsWith('http://')) href = h;
          }
          cards.push({ kind: 'file', title, subtitle: badge + ' 文件 · 可在电脑端下载查看', badge, href });
          if (cards.length >= 6) break;
        }
        return cards;
      };

      const OPTION_IGNORE_RE = /^(?:复制|copy|copy code|赞|踩|like|dislike|分享|share|重试|retry|重新生成|regenerate|回复|reply|编辑|edit|更多|more|下载|download|关闭|close|取消|cancel|停止|stop|播放|play|暂停|pause|静音|mute|全屏|fullscreen|允许|拒绝|批准|allow|deny|approve|reject|总是允许|允许一次|always allow|allow once|收起|展开|show more|show less|留下心情|共享页面)$/i;
      const extractOptions = (rootNode) => {
        const opts = [];
        const seen = new Set();
        if (!rootNode || !rootNode.querySelectorAll) return opts;
        for (const btn of rootNode.querySelectorAll('button, [role="button"]')) {
          if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;
          if (btn.closest && btn.closest('nav, aside, header, footer, form, pre, code, [class*="presentation-file" i], [data-testid*="file" i]')) continue;
          if (!isLayoutVisible(btn, 36, 22)) continue;
          const r = btn.getBoundingClientRect();
          if (r.height > 76 || r.width < 36) continue;
          const label = (btn.innerText || btn.textContent || '').replace(/\s+/g, ' ').trim();
          if (label.length < 2 || label.length > 64) continue;
          if (CHROME_LINE_RE.test(label) || OPTION_IGNORE_RE.test(label)) continue;
          if (FILE_EXT_RE.test(label)) continue;
          if (seen.has(label)) continue;
          seen.add(label);
          opts.push(label);
          if (opts.length >= 6) break;
        }
        return opts;
      };

      const parseRgb = (bg) => {
        const m = String(bg || '').match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
        if (!m) return null;
        const a = m[4] === undefined ? 1 : parseFloat(m[4]);
        if (a < 0.12) return null;
        return { r: +m[1], g: +m[2], b: +m[3], a };
      };
      const colorLuma = (c) => c ? (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) : -1;
      const colorSat = (c) => c ? (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)) : 0;
      const feedBg = (() => {
        try { return getComputedStyle(feedRoot).backgroundColor || ''; } catch (_) { return ''; }
      })();
      const bodyBg = (() => {
        try { return getComputedStyle(document.body).backgroundColor || ''; } catch (_) { return ''; }
      })();
      const feedLuma = (() => {
        const fc = parseRgb(feedBg) || parseRgb(bodyBg);
        return fc ? colorLuma(fc) : 245;
      })();
      const isAccentUserStyle = (st) => {
        if (!st) return false;
        const bg = parseRgb(st.backgroundColor);
        if (!bg) return false;
        const fg = parseRgb(st.color);
        const bgL = colorLuma(bg);
        const fgL = fg ? colorLuma(fg) : -1;
        const sat = colorSat(bg);
        // Vivid colored user bubble (blue / purple / indigo / green) with light text
        if (sat >= 48 && bgL < 185 && (fgL < 0 || fgL >= 175)) return true;
        // Dark monochrome user bubble in light theme with white text
        if (feedLuma > 190 && bgL < 62 && fgL >= 195) return true;
        return false;
      };
      const isNeutralAssistantStyle = (st) => {
        if (!st) return false;
        const bg = parseRgb(st.backgroundColor);
        if (!bg) return false;
        const fg = parseRgb(st.color);
        const bgL = colorLuma(bg);
        const fgL = fg ? colorLuma(fg) : -1;
        const sat = colorSat(bg);
        if (feedLuma > 190 && sat <= 24 && bgL >= 185 && fgL >= 0 && fgL <= 125) return true;
        return false;
      };
      const maxCornerRadius = (st) => Math.max(
        parseFloat(st.borderTopLeftRadius || '0') || 0,
        parseFloat(st.borderTopRightRadius || '0') || 0,
        parseFloat(st.borderBottomLeftRadius || '0') || 0,
        parseFloat(st.borderBottomRightRadius || '0') || 0
      );
      const hasDistinctBg = (st) => {
        const bg = st.backgroundColor || '';
        const c = parseRgb(bg);
        if (!c) return false;
        if (bg === feedBg || bg === bodyBg) return false;
        return true;
      };

      const feedRect = feedRoot.getBoundingClientRect();

      const detectRoleHint = (el, bubbleEl) => {
        const checkEl = el;
        const attrRole = (checkEl.getAttribute('data-message-author-role') || checkEl.getAttribute('data-role') || '').toLowerCase();
        if (attrRole === 'user' || attrRole === 'human') return 'user';
        if (attrRole === 'assistant' || attrRole === 'bot' || attrRole === 'model') return 'assistant';
        const tid = (checkEl.getAttribute('data-testid') || '').toLowerCase();
        if (/(?:^|[-_])(user|human|outgoing|self)(?:$|[-_])/.test(tid)) return 'user';
        if (/(?:^|[-_])(assistant|bot|incoming|muse|ai)(?:$|[-_])/.test(tid)) return 'assistant';

        const probe = bubbleEl || el;
        const pr = probe.getBoundingClientRect();
        // Check vivid user bubble / neutral gray assistant bubble
        let cur = probe;
        for (let d = 0; cur && cur !== feedRoot && d < 4; d++) {
          try {
            const st = getComputedStyle(cur);
            if (isAccentUserStyle(st)) return 'user';
            if (d === 0 && isNeutralAssistantStyle(st)) return 'assistant';
          } catch (_) {}
          cur = cur.parentElement;
        }
        // Check CSS flex/margin alignment up to 5 ancestors inside feedRoot
        cur = probe;
        for (let d = 0; cur && cur !== feedRoot && d < 5; d++) {
          try {
            const st = getComputedStyle(cur);
            const cr = cur.getBoundingClientRect();
            const par = cur.parentElement;
            const parW = par ? par.getBoundingClientRect().width : feedRect.width;
            if ((st.alignSelf === 'flex-end' || st.alignSelf === 'end') && cr.width < parW * 0.86) return 'user';
            if ((st.alignSelf === 'flex-start' || st.alignSelf === 'start') && cr.width < parW * 0.86) return 'assistant';
            const ml = parseFloat(st.marginLeft || '0') || 0;
            const mr = parseFloat(st.marginRight || '0') || 0;
            if (ml >= 52 && mr <= 18 && cr.width < parW * 0.82) return 'user';
            if (par && par !== feedRoot) {
              const pst = getComputedStyle(par);
              if ((pst.display === 'flex' || pst.display === 'inline-flex') && !/column/.test(pst.flexDirection || '')) {
                if ((pst.justifyContent === 'flex-end' || pst.justifyContent === 'end') && cr.width < parW * 0.86) return 'user';
                if ((pst.justifyContent === 'flex-start' || pst.justifyContent === 'start') && cr.width < parW * 0.86) return 'assistant';
              }
            }
          } catch (_) {}
          cur = cur.parentElement;
        }
        // Small circular avatar to the left of the bubble strongly indicates assistant message
        if (el !== probe) {
          for (const img of el.querySelectorAll('img')) {
            const ir = img.getBoundingClientRect();
            if (ir.width >= 16 && ir.width <= 48 && ir.height >= 16 && ir.height <= 48 && ir.right <= pr.left + 8) {
              return 'assistant';
            }
          }
        }
        return null;
      };

      const isMessageWrapper = (el) => {
        const tid = (el.getAttribute('data-testid') || '').toLowerCase();
        if (/list|container|scroll|wrapper|feed|history|timestamp|time|date|header|footer|avatar/.test(tid)) return true;
        const nested = el.querySelectorAll('[data-message-author-role], [data-role="user"], [data-role="assistant"], [data-testid="message-bubble"], [data-testid="message-text"], article').length;
        return nested > 1;
      };

      const rawItems = [];

      // Tier 1: Explicit semantic message nodes
      const explicitSel = '[data-message-author-role], [data-role="user"], [data-role="assistant"], [data-testid="message-bubble"], [data-testid="message-text"], [data-testid*="message-item" i], [data-testid*="chat-message" i], [data-testid*="turn" i], article';
      const explicit = Array.from(feedRoot.querySelectorAll(explicitSel))
        .filter((n) => !isExcluded(n) && !isMessageWrapper(n) && isLayoutVisible(n, 16, 12));
      const keptExplicit = explicit.filter((n) => !explicit.some((o) => o !== n && o.contains(n)));
      for (const n of keptExplicit) {
        const r = n.getBoundingClientRect();
        if (r.top >= compTop) continue;
        const txt = extractCleanText(n);
        const imgs = extractImages(n);
        const vids = extractVideos(n);
        const audios = extractAudios(n);
        const links = extractLinks(n);
        const cards = extractCards(n);
        const options = extractOptions(n);
        if (!txt && imgs.length === 0 && vids.length === 0 && audios.length === 0 && links.length === 0 && cards.length === 0 && options.length === 0) continue;
        rawItems.push({ el: n, probe: n, rect: r, top: r.top, roleHint: detectRoleHint(n, n), content: txt, images: imgs, videos: vids, audios, links, cards, options });
      }

      // Tier 2: Meta Messenger / Muse row-based DOM ([role="row"], [role="listitem"], [role="gridcell"])
      if (rawItems.length < 2) {
        const rowItems = [];
        const rows = Array.from(feedRoot.querySelectorAll('[role="row"], [role="listitem"], [role="gridcell"]'))
          .filter((n) => !isExcluded(n) && isLayoutVisible(n, 24, 16));
        const keptRows = rows.filter((n) => !rows.some((o) => o !== n && o.contains(n) && o.querySelectorAll('[role="row"], [role="listitem"]').length === 0));
        const leafRows = rows.filter((n) => !rows.some((o) => o !== n && n.contains(o)));
        const useRows = leafRows.length >= keptRows.length ? leafRows : keptRows;
        for (const row of useRows) {
          const rr = row.getBoundingClientRect();
          if (rr.top >= compTop) continue;
          let innerBubble = null;
          for (const sub of row.querySelectorAll('div, span, p')) {
            if (!isLayoutVisible(sub, 16, 14)) continue;
            const sr = sub.getBoundingClientRect();
            if (sr.width >= feedRect.width * 0.92) continue;
            try {
              const st = getComputedStyle(sub);
              if (isAccentUserStyle(st) || (hasDistinctBg(st) && maxCornerRadius(st) >= 6)) {
                innerBubble = sub;
                break;
              }
            } catch (_) {}
          }
          if (!innerBubble) {
            innerBubble = row.querySelector('[dir="auto"], [class*="markdown" i], [class*="prose" i]') || row;
          }
          const txt = extractCleanText(row);
          const imgs = extractImages(row);
          const vids = extractVideos(row);
          const audios = extractAudios(row);
          const links = extractLinks(row);
          const cards = extractCards(row);
          const options = extractOptions(row);
          if (!txt && imgs.length === 0 && vids.length === 0 && audios.length === 0 && links.length === 0 && cards.length === 0 && options.length === 0) continue;
          const pr = innerBubble.getBoundingClientRect();
          rowItems.push({ el: row, probe: innerBubble, rect: pr, top: rr.top, roleHint: detectRoleHint(row, innerBubble), content: txt, images: imgs, videos: vids, audios, links, cards, options });
        }
        if (rowItems.length > rawItems.length) {
          rawItems.length = 0;
          rawItems.push(...rowItems);
        }
      }

      // Tier 3: Universal visual bubble + text block extraction
      if (rawItems.length === 0) {
        const bubbles = [];
        for (const el of feedRoot.querySelectorAll('div, section, span')) {
          if (isExcluded(el) || !isLayoutVisible(el, 20, 18)) continue;
          const r = el.getBoundingClientRect();
          if (r.top >= compTop || r.width > feedRect.width * 0.94) continue;
          try {
            const st = getComputedStyle(el);
            const rad = maxCornerRadius(st);
            if ((isAccentUserStyle(st) && rad >= 4) || (hasDistinctBg(st) && rad >= 6)) {
              const txt = extractCleanText(el);
              const imgs = extractImages(el);
              const vids = extractVideos(el);
              const links = extractLinks(el);
              if (txt || imgs.length > 0 || vids.length > 0 || links.length > 0) {
                bubbles.push({ el, r, txt, imgs, vids, links, isAccent: isAccentUserStyle(st) });
              }
            }
          } catch (_) {}
        }
        const keptBubbles = bubbles.filter((b) => !bubbles.some((o) => o.el !== b.el && o.el.contains(b.el)));
        for (const b of keptBubbles) {
          rawItems.push({ el: b.el, probe: b.el, rect: b.r, top: b.r.top, roleHint: b.isAccent ? 'user' : detectRoleHint(b.el, b.el), content: b.txt, images: b.imgs, videos: b.vids, links: b.links });
        }

        const textBlocks = [];
        for (const el of feedRoot.querySelectorAll('[dir="auto"], [class*="markdown" i], [class*="prose" i]')) {
          if (isExcluded(el) || !isLayoutVisible(el, 16, 14)) continue;
          if (keptBubbles.some((b) => b.el === el || b.el.contains(el) || el.contains(b.el))) continue;
          const r = el.getBoundingClientRect();
          if (r.top >= compTop) continue;
          const txt = extractCleanText(el);
          const imgs = extractImages(el);
          const vids = extractVideos(el);
          const links = extractLinks(el);
          if (!txt && imgs.length === 0 && vids.length === 0 && links.length === 0) continue;
          textBlocks.push({ el, r, txt, imgs, vids, links });
        }
        const keptBlocks = textBlocks.filter((b) => !textBlocks.some((o) => o.el !== b.el && o.el.contains(b.el)));
        for (const b of keptBlocks) {
          rawItems.push({ el: b.el, probe: b.el, rect: b.r, top: b.r.top, roleHint: detectRoleHint(b.el, b.el), content: b.txt, images: b.imgs, videos: b.vids, links: b.links });
        }
      }

      // Capture any standalone generated images/videos in feedRoot not already inside a scraped item
      for (const mEl of feedRoot.querySelectorAll('img, video')) {
        if (isExcluded(mEl)) continue;
        const r = mEl.getBoundingClientRect();
        if (r.top >= compTop || r.width < 72 || r.height < 56) continue;
        if (rawItems.some((it) => it.el && (it.el === mEl || it.el.contains(mEl)))) continue;
        const imgs = mEl.tagName === 'IMG' ? extractImages(mEl) : [];
        const vids = mEl.tagName === 'VIDEO' ? extractVideos(mEl) : [];
        if (imgs.length > 0 || vids.length > 0) {
          rawItems.push({ el: mEl, probe: mEl, rect: r, top: r.top, roleHint: 'assistant', content: '', images: imgs, videos: vids, links: [] });
        }
      }

      // Pass 2: Resolve any undecided roles using the true message track inside feedRoot (immune to outer sidebars!)
      let trackLeft = Infinity, trackRight = -Infinity;
      for (const item of rawItems) {
        if (item.rect && item.rect.width > 12) {
          if (item.rect.left < trackLeft) trackLeft = item.rect.left;
          if (item.rect.right > trackRight) trackRight = item.rect.right;
        }
      }
      if (!Number.isFinite(trackLeft)) { trackLeft = feedRect.left; trackRight = feedRect.right; }
      const refLeft = Math.max(feedRect.left, trackLeft);
      const refRight = Math.min(feedRect.right, Math.max(trackRight, feedRect.left + feedRect.width * 0.72));
      const refWidth = Math.max(180, refRight - refLeft);
      for (const item of rawItems) {
        if (item.roleHint) {
          item.role = item.roleHint;
        } else {
          const r = item.rect;
          if (r && r.width > 0 && r.width < refWidth * 0.80) {
            const leftGap = r.left - refLeft;
            const rightGap = refRight - r.right;
            // Must be clearly indented from left AND anchored near right edge to be user
            if (leftGap >= 56 && rightGap <= 42 && leftGap > rightGap + 44) {
              item.role = 'user';
            } else {
              item.role = 'assistant';
            }
          } else {
            item.role = 'assistant';
          }
        }
      }

      // Sort strictly in visual / document order & deduplicate
      rawItems.sort((a, b) => {
        if (Math.abs(a.top - b.top) > 6) return a.top - b.top;
        if (a.el && b.el && a.el !== b.el) {
          const pos = a.el.compareDocumentPosition(b.el);
          if (pos & 4) return -1;
          if (pos & 2) return 1;
        }
        return 0;
      });

      const messages = [];
      for (const item of rawItems) {
        const content = (item.content || '').trim();
        const images = Array.isArray(item.images) ? item.images : [];
        const videos = Array.isArray(item.videos) ? item.videos : [];
        const audios = Array.isArray(item.audios) ? item.audios : [];
        const links = Array.isArray(item.links) ? item.links : [];
        const cards = Array.isArray(item.cards) ? item.cards : [];
        const options = item.role === 'assistant' && Array.isArray(item.options) ? item.options : [];
        if (!content && images.length === 0 && videos.length === 0 && audios.length === 0 && links.length === 0 && cards.length === 0 && options.length === 0) continue;
        const prev = messages[messages.length - 1];
        // Attach standalone media/cards/options directly onto the immediately preceding assistant bubble
        if (!content && prev && prev.role === item.role && (images.length > 0 || videos.length > 0 || audios.length > 0 || cards.length > 0 || options.length > 0)) {
          if (images.length > 0) {
            prev.images = Array.from(new Set([...(prev.images || []), ...images])).slice(0, 4);
          }
          if (videos.length > 0) {
            prev.videos = [...(prev.videos || []), ...videos].slice(0, 2);
          }
          if (audios.length > 0) {
            prev.audios = [...(prev.audios || []), ...audios].slice(0, 2);
          }
          if (cards.length > 0) {
            prev.cards = [...(prev.cards || []), ...cards].slice(0, 6);
          }
          if (options.length > 0) {
            prev.options = Array.from(new Set([...(prev.options || []), ...options])).slice(0, 6);
          }
          continue;
        }
        // Avoid exact duplicate of immediately previous item
        if (prev && prev.role === item.role && prev.content === content && (prev.images || []).join(',') === images.join(',') && (prev.videos || []).length === videos.length && (prev.audios || []).length === audios.length && (prev.cards || []).length === cards.length && (prev.options || []).length === options.length) {
          continue;
        }
        // Drop substring duplicate from nested extraction
        if (prev && prev.role === item.role && content && prev.content && prev.content.includes(content) && images.length === 0 && videos.length === 0 && audios.length === 0 && links.length === 0 && cards.length === 0 && options.length === 0) {
          continue;
        }
        const msg = { role: item.role, content };
        if (images.length > 0) msg.images = images;
        if (videos.length > 0) msg.videos = videos;
        if (audios.length > 0) msg.audios = audios;
        if (links.length > 0) msg.links = links;
        if (cards.length > 0) msg.cards = cards;
        if (options.length > 0) msg.options = options;
        messages.push(msg);
      }

      const bodyLen = ((document.body && document.body.innerText) || '').trim().length;
      let __userOrdinal = 0;
      for (const m of messages) {
        if (m && m.role === 'user') m.userOrdinal = __userOrdinal++;
      }
      return JSON.stringify({
        ok: true,
        title: (document.title || 'Muse').replace(/\s*[-|·]\s*Muse.*$/i, '').trim() || 'Muse',
        url: location.href,
        isGenerating,
        hasPendingApproval,
        approvalDetail,
        hasComposer: Boolean(comp),
        bodyLen,
        totalUserMessages: __userOrdinal,
        messages: messages.slice(-80),
      });
    } catch (err) {
      return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
    }
  })();
  """#

  static func buildRelayClickOptionJs(label: String) -> String {
    let encoded = (try? String(data: JSONSerialization.data(withJSONObject: [label], options: []), encoding: .utf8)) ?? "[]"
    return """
    (() => {
      try {
        const target = (\(encoded))[0] || '';
        if (!target) return JSON.stringify({ ok: false, clicked: false });
        const norm = (s) => String(s || '').replace(/\\s+/g, ' ').trim();
        const btns = Array.from(document.querySelectorAll('button, [role="button"]')).reverse();
        for (const btn of btns) {
          if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;
          if (btn.closest && btn.closest('nav, aside, header, footer, form')) continue;
          const r = btn.getBoundingClientRect();
          if (r.width < 24 || r.height < 18) continue;
          if (norm(btn.innerText || btn.textContent) === norm(target)) {
            btn.scrollIntoView({ block: 'center', behavior: 'instant' });
            btn.click();
            return JSON.stringify({ ok: true, clicked: true });
          }
        }
        return JSON.stringify({ ok: true, clicked: false });
      } catch (err) {
        return JSON.stringify({ ok: false, clicked: false, error: String(err && (err.message || err)) });
      }
    })();
    """
  }

  static func buildRelayApprovePendingJs(decision: String = "allow") -> String {
    let decJson = jsonString(decision.lowercased() == "deny" ? "deny" : "allow")
    return #"""
  (() => {
    try {
      const decision = __DECISION__;
      const dispatchClick = (el) => {
        const rect = el.getBoundingClientRect();
        const opts = {
          bubbles: true, cancelable: true, view: window, button: 0,
          clientX: rect.width > 0 ? Math.round(rect.left + rect.width / 2) : 1,
          clientY: rect.height > 0 ? Math.round(rect.top + rect.height / 2) : 1,
        };
        try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch (_) {}
        try { el.focus(); } catch (_) {}
        try {
          if (typeof PointerEvent === 'function') {
            el.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1 }));
          }
        } catch (_) {}
        try { el.dispatchEvent(new MouseEvent('mousedown', { ...opts, buttons: 1 })); } catch (_) {}
        try {
          if (typeof PointerEvent === 'function') {
            el.dispatchEvent(new PointerEvent('pointerup', { ...opts, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 0 }));
          }
        } catch (_) {}
        try { el.dispatchEvent(new MouseEvent('mouseup', { ...opts, buttons: 0 })); } catch (_) {}
        try {
          if (typeof el.click === 'function') el.click();
          else el.dispatchEvent(new MouseEvent('click', opts));
        } catch (_) {}
      };
      const isHidden = (el) => {
        if (!el || !el.isConnected) return true;
        let cur = el;
        for (let d = 0; cur && cur.nodeType === 1 && d < 8; d++) {
          try {
            const st = getComputedStyle(cur);
            if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return true;
          } catch (_) {}
          cur = cur.parentElement;
        }
        return false;
      };
      const getLbl = (b) => ((b.innerText || b.getAttribute('aria-label') || b.getAttribute('title') || '').replace(/\s+/g, ' ').trim());
      const allowRe = /^(?:允许|允許|同意|确认|確認|批准|继续|繼續|仅本次允许|僅本次允許|始终允许|始終允許|运行|運行|执行|執行|Allow|Approve|Confirm|Continue|Accept|Allow once|Always allow|Run|Run command|Proceed)$/i;
      const denyRe = /^(?:拒绝|拒絕|取消|不允许|不允許|不同意|Deny|Reject|Cancel|Decline|Don't allow)$/i;
      const dangerRe = /(?:删除|刪除|清除|重置|覆盖|覆蓋|强制|強制|格式化|退出|注销|登出|delete|remove|drop|reset|overwrite|format|logout)/i;

      const authBtn = typeof window.__museFindAuthPrompt === 'function' ? window.__museFindAuthPrompt() : null;
      if (decision === 'allow' && authBtn && !authBtn.disabled && authBtn.getAttribute('aria-disabled') !== 'true') {
        dispatchClick(authBtn);
        return JSON.stringify({ ok: true, approved: true, decision: 'allow', label: getLbl(authBtn) });
      }

      const targetRe = decision === 'deny' ? denyRe : allowRe;
      const scopes = [];
      if (authBtn) {
        const authBox = authBtn.closest('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog, [class*="permission" i], [class*="approval" i], [class*="confirm" i], [data-testid*="approval" i], [data-testid*="permission" i]')
          || authBtn.parentElement?.parentElement
          || authBtn.parentElement;
        if (authBox) scopes.push(authBox);
      }
      for (const s of document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog, [class*="permission" i], [class*="approval" i], [class*="confirm" i], [data-testid*="approval" i], [data-testid*="permission" i]')) {
        if (!scopes.includes(s)) scopes.push(s);
      }
      for (const scope of scopes) {
        if (!scope || isHidden(scope)) continue;
        const btns = Array.from(scope.querySelectorAll('button, [role="button"]')).filter((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true' && !isHidden(b));
        const hasAllow = btns.some((b) => allowRe.test(getLbl(b)) && !denyRe.test(getLbl(b)));
        const hasDeny = btns.some((b) => denyRe.test(getLbl(b)));
        if (!authBtn && !(hasAllow && hasDeny)) continue;
        for (const b of btns) {
          const r = b.getBoundingClientRect();
          if (r.width < 18 || r.height < 14) continue;
          const txt = getLbl(b);
          if (!txt) continue;
          if (decision === 'allow' && (denyRe.test(txt) || dangerRe.test(txt))) continue;
          if (targetRe.test(txt)) {
            dispatchClick(b);
            return JSON.stringify({ ok: true, approved: decision === 'allow', denied: decision === 'deny', decision, label: txt });
          }
        }
      }
      return JSON.stringify({ ok: true, approved: false, denied: false, decision });
    } catch (err) {
      return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
    }
  })();
  """#.replacingOccurrences(of: "__DECISION__", with: decJson)
  }

  static let relayApprovePendingJs: String = buildRelayApprovePendingJs(decision: "allow")

  static let relayOpenSideChatsJs: String = #"""
(() => {
  try {
    const isVis = (el, minW = 14, minH = 14) => {
      if (!el || !el.isConnected) return false;
      const r = el.getBoundingClientRect();
      if (r.width < minW || r.height < minH) return false;
      try {
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return false;
      } catch (_) {}
      return true;
    };
    const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const labelOf = (el) => clean((el.innerText || '').split(/\r?\n/)[0] || '')
      || clean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
    const ariaOf = (el) => clean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
    // Drawer/section entries only. Bare 副聊天室/副聊天室選項/聊天室 opens
    // the side-chat list; 新副聊天室 is a create action and 主要聊天室 is
    // main-chat navigation, so neither is ever clicked here. Existing chat
    // titles never match these anchored labels.
    const NEW_SIDE_RE = /^(?:(?:副聊天室|旁聊)\s*[+＋]|[+＋]\s*(?:副聊天室|旁聊)|(?:新建|建立|新增|开始|開始|发起|發起|开启|開啟|创建|創建|开|開)\s*新?(?:副聊天室|旁聊)|新(?:副聊天室|旁聊)|(?:new|create|start|open)\s+side\s+(?:chat|conversation|thread))\s*[+＋›>]?$/i;
    const DRAWER_ENTRIES = [
      { kind: 'side_chat_options', re: /^(?:副聊天室選項|副聊天室选项|旁聊選項|旁聊选项|side\s*chat\s*options?)$/i },
      { kind: 'side_chat_section', re: /^(?:副聊天室|旁聊|子对话|子對話|侧边对话|側邊對話|全部旁聊|全部副聊天室|Side\s*chats?|Side\s*threads?|Threads?)$/i },
      { kind: 'chat_section', re: /^(?:聊天室|聊天室選項|聊天室选项|Chats?)$/i },
    ];
    const MENU_BTN_RE = /(?:副聊天室|聊天室|旁聊|side\s*chat|thread|sidebar|drawer|menu|侧边栏|側邊欄|菜单|選單|会话列表|對話列表)/i;
    const clickEl = (el) => {
      const rect = el.getBoundingClientRect();
      const base = { bubbles: true, cancelable: true, view: window,
        clientX: rect.width > 0 ? Math.round(rect.left + rect.width / 2) : 1,
        clientY: rect.height > 0 ? Math.round(rect.top + rect.height / 2) : 1, button: 0 };
      try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch (_) {}
      try { el.focus(); } catch (_) {}
      try {
        if (typeof PointerEvent === 'function') {
          el.dispatchEvent(new PointerEvent('pointerdown', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1 }));
        }
      } catch (_) {}
      try { el.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 })); } catch (_) {}
      try {
        if (typeof PointerEvent === 'function') {
          el.dispatchEvent(new PointerEvent('pointerup', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 0 }));
        }
      } catch (_) {}
      try { el.dispatchEvent(new MouseEvent('mouseup', { ...base, buttons: 0 })); } catch (_) {}
      try {
        if (typeof el.click === 'function') el.click();
        else el.dispatchEvent(new MouseEvent('click', base));
      } catch (_) {}
    };

    const clickables = Array.from(document.querySelectorAll('button, a, [role="button"], [role="tab"], [role="menuitem"], summary, div[tabindex="0"]'))
      .filter((el) => isVis(el, 16, 16) && !el.disabled && el.getAttribute('aria-disabled') !== 'true');
    // If a create entry is already visible, the drawer/section is open;
    // clicking the section toggle again could close it.
    const newSideBtn = clickables.find((el) => NEW_SIDE_RE.test(labelOf(el)) || NEW_SIDE_RE.test(ariaOf(el)));
    if (newSideBtn) {
      return JSON.stringify({ ok: true, clicked: false, alreadyOpen: true, kind: 'new_side_chat_visible', label: labelOf(newSideBtn) || ariaOf(newSideBtn) });
    }
    for (const entry of DRAWER_ENTRIES) {
      const btn = clickables.find((el) => entry.re.test(labelOf(el)) || entry.re.test(ariaOf(el)));
      if (!btn) continue;
      const label = labelOf(btn) || ariaOf(btn);
      if (btn.getAttribute('aria-expanded') === 'true') {
        return JSON.stringify({ ok: true, clicked: false, alreadyOpen: true, kind: entry.kind, label });
      }
      clickEl(btn);
      return JSON.stringify({ ok: true, clicked: true, alreadyOpen: false, kind: entry.kind, label });
    }
    const openDialog = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]')).find((d) => isVis(d, 160, 160));
    if (openDialog) return JSON.stringify({ ok: true, clicked: false, alreadyOpen: true, kind: 'dialog' });
    const topLeftBtns = clickables.filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width >= 20 && r.width <= 120 && r.height >= 20 && r.height <= 64 && r.left < 140 && r.top < 110;
    });
    const menuBtn = topLeftBtns.find((b) => MENU_BTN_RE.test(clean((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.innerText || '')))) || topLeftBtns[0];
    if (menuBtn) {
      clickEl(menuBtn);
      return JSON.stringify({ ok: true, clicked: true, alreadyOpen: false, kind: 'menu_btn' });
    }
    return JSON.stringify({ ok: true, clicked: false, alreadyOpen: false, kind: 'not_found' });
  } catch (err) {
    return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
  }
})();
"""#

  static let relayCloseOverlayJs: String = #"""
  (() => {
    try {
      const ev = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true });
      document.dispatchEvent(ev);
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]'));
      for (const d of dialogs) {
        const r = d.getBoundingClientRect();
        if (r.width < 100 || r.height < 100) continue;
        const closeBtn = Array.from(d.querySelectorAll('button, [role="button"]')).find((b) => {
          const lbl = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.innerText || '')).trim();
          return /^(?:关闭|Close|×|✕|返回|Back)$/i.test(lbl);
        });
        if (closeBtn) closeBtn.click();
      }
      return JSON.stringify({ ok: true });
    } catch (err) {
      return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
    }
  })();
  """#

  static let relayOpenSpacesJs: String = #"""
  (() => {
    try {
      const isVis = (el, minW = 14, minH = 14) => {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        if (r.width < minW || r.height < minH) return false;
        try {
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return false;
        } catch (_) {}
        return true;
      };
      const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
      const MAIN_OR_FEED_RE = /^(?:主聊|主聊天|主对话|Main\s*chat|动态|Feed|Activity)$/i;
      const SPACE_TAB_RE = /^(?:空间|全部空间|我的空间|Spaces|Workspace|工作空间)$/i;
      const SIDEBAR_BTN_RE = /(?:侧边栏|展开|菜单|sidebar|drawer|menu|navigation|nav)/i;

      const clickables = Array.from(document.querySelectorAll('a, button, [role="button"], [role="tab"], [role="menuitem"], summary, div[tabindex="0"]'))
        .filter((el) => isVis(el, 16, 16));

      // If left primary rail is already visible (主聊天/动态 visible on left), don't accidentally click a Space item
      const leftRailVisible = clickables.some((el) => {
        const r = el.getBoundingClientRect();
        const txt = clean((el.innerText || '').split(/\r?\n/)[0] || '');
        return r.left < 280 && MAIN_OR_FEED_RE.test(txt);
      });
      if (leftRailVisible) {
        return JSON.stringify({ ok: true, clicked: false, alreadyOpen: true, kind: 'left_rail' });
      }

      // 1) Look for an explicit "空间" / "/spaces" top-level nav tab (never a user space like "空间总入口")
      const spaceTab = clickables.find((el) => {
        const href = (el.getAttribute('href') || '').toLowerCase();
        const txt = clean((el.innerText || '').split(/\r?\n/)[0] || '');
        const aria = clean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
        return href === '/spaces' || href.endsWith('/spaces') || SPACE_TAB_RE.test(txt) || SPACE_TAB_RE.test(aria);
      });
      if (spaceTab) {
        if (spaceTab.getAttribute('aria-expanded') === 'true') return JSON.stringify({ ok: true, clicked: false, alreadyOpen: true });
        spaceTab.click();
        return JSON.stringify({ ok: true, clicked: true, kind: 'space_tab', label: clean(spaceTab.innerText || spaceTab.getAttribute('aria-label') || '空间') });
      }

      // 2) Otherwise expand collapsed top-left sidebar toggle so the Spaces list appears
      const topLeftBtns = clickables.filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width >= 20 && r.width <= 110 && r.height >= 20 && r.height <= 64 && r.left < 130 && r.top < 110;
      });
      const toggleBtn = topLeftBtns.find((b) => {
        const lbl = clean((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.innerText || ''));
        return SIDEBAR_BTN_RE.test(lbl);
      }) || topLeftBtns[0];
      if (toggleBtn) {
        toggleBtn.click();
        return JSON.stringify({ ok: true, clicked: true, kind: 'sidebar_toggle', label: clean(toggleBtn.getAttribute('aria-label') || toggleBtn.innerText || '') });
      }
      return JSON.stringify({ ok: true, clicked: false });
    } catch (err) {
      return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
    }
  })();
  """#

  static let relayListThreadsJs: String = #"""
  (() => {
    try {
      const isVis = (el, minW = 12, minH = 12) => {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        if (r.width < minW || r.height < minH) return false;
        try {
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return false;
        } catch (_) {}
        return true;
      };
      const cleanLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();
      const NAV_SECTION_RE = /^(?:对话|聊天|主页|首页|消息|Chat|Chats|Home|空间|Spaces|工作台|电脑|Computer|Workspace|邮件|收件箱|Inbox|Mail|媒体|视频|Media|应用|插件|工具|连接|Apps|Tools|Integrations|设置|偏好|偏好设置|Settings|Preferences)$/i;
      const MAIN_CHAT_RE = /^(?:主聊|主聊天|主对话|Main\s*chat|Main)$/i;
      const FEED_RE = /^(?:动态|Activity|Feed|Updates|探索|Discover)$/i;
      const TRIGGER_OR_CHROME_RE = /^(?:旁聊|子对话|侧边对话|Side\s*chats?|Side\s*threads?|Threads?|最近|历史|全部|置顶|Pinned|Recent|History|All|关闭|Close|返回|Back|退出|注销|登录|注册|Log out|Sign out|Upgrade|升级|帮助|Help|隐私|Privacy|条款|Terms|折叠|收起|展开|Collapse|Expand|Search|搜索|更多|更多选项|More|发送|Send|停止|Stop|分享|Share|编辑|Edit|删除|Delete|取消|Cancel|确认|Confirm)$/i;
      const NEW_THREAD_RE = /^(?:新建旁聊|新旁聊|开始旁聊|新建对话|新对话|发起旁聊|New\s*side\s*chat|New\s*thread|New\s*chat|\+\s*(?:旁聊|新建|New))$/i;
      const NEW_SPACE_RE = /^(?:新建空间|新空间|创建空间|New\s*space|Create\s*space|\+\s*空间)$/i;
      const SPACE_HEADING_RE = /(?:空间|Spaces?|工作空间|Workspace|文档|笔记|知识库)/i;
      const SIDE_HEADING_RE = /(?:旁聊|子对话|Side\s*chats?|Side\s*threads?|Threads?)/i;

      const curPath = (location.pathname || '/').replace(/\/+$/, '') || '/';
      const winW = window.innerWidth || 1000;
      const winH = window.innerHeight || 800;

      const composer = Array.from(document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]'))
        .filter((el) => isVis(el, 80, 14))
        .sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0] || null;
      let chatMainCol = null;
      if (composer) {
        let cur = composer.parentElement;
        while (cur && cur !== document.body) {
          const r = cur.getBoundingClientRect();
          if (r.height >= winH * 0.45 && r.width >= 260 && r.width <= winW * 0.92) { chatMainCol = cur; break; }
          cur = cur.parentElement;
        }
      }

      const navTabs = [];
      let newSideChatLabel = '';
      let newSpaceLabel = '';
      const seenNavKeys = new Set();

      const parseHref = (el) => {
        const a = el.tagName === 'A' ? el : (el.querySelector ? el.querySelector('a[href]') : null);
        const raw = (a && a.getAttribute('href')) || el.getAttribute('href') || '';
        if (!raw || raw.startsWith('#') || raw.startsWith('javascript:')) return { fullHref: '', pathname: '' };
        try {
          const u = new URL(raw, location.origin);
          if (u.hostname === 'muse.ai' || u.hostname.endsWith('.muse.ai')) {
            return { fullHref: u.href, pathname: (u.pathname || '/').replace(/\/+$/, '') || '/' };
          }
        } catch (_) {}
        return { fullHref: '', pathname: '' };
      };

      const addNavTab = (label, fullHref, pathname, isActive, hasUnread) => {
        const key = (pathname || label).toLowerCase();
        if (!key || seenNavKeys.has(key)) return;
        seenNavKeys.add(key);
        navTabs.push({ label: label || pathname.replace(/^\//, '') || '主聊天', href: fullHref, pathname, active: Boolean(isActive), unread: Boolean(hasUnread) });
      };

      // 1) Collect Muse top-level nav links / bottom bar tabs
      for (const el of document.querySelectorAll('nav a, nav button, aside a, aside button, [role="navigation"] a, [role="navigation"] button, a[href^="/"]')) {
        if (!isVis(el, 18, 18)) continue;
        const r = el.getBoundingClientRect();
        const { fullHref, pathname } = parseHref(el);
        const aria = cleanLine(el.getAttribute('aria-label') || el.getAttribute('title') || '');
        const txt = cleanLine((el.innerText || '').split(/\r?\n/)[0] || '');
        const label = (txt || aria).slice(0, 36);
        const inBottomOrNav = r.top > winH - 110 || Boolean(el.closest('nav, [role="navigation"]')) || r.left < 96;
        const isKnownPath = /^\/(?:spaces|settings|inbox|mail|media|apps|tools|computer|profile|account|explore|files|memory|feed|activity)?$/.test(pathname);
        if ((NAV_SECTION_RE.test(label) || FEED_RE.test(label) || (isKnownPath && pathname)) && inBottomOrNav) {
          const isActive = el.getAttribute('aria-current') === 'page' || el.getAttribute('aria-selected') === 'true' || (pathname && pathname === curPath);
          const hasUnread = Boolean(el.querySelector('[class*="unread" i], [class*="dot" i], [class*="badge" i]') || /未读|unread/i.test(aria));
          const displayLabel = label || (pathname === '/' ? '主聊天' : pathname === '/spaces' ? '空间' : pathname === '/settings' ? '设置' : pathname.replace(/^\//, ''));
          addNavTab(displayLabel, fullHref, pathname, isActive, hasUnread);
        }
      }

      // 2) Locate sidebar / drawer / popover / rail containers (including non-scrolling flex rails!)
      const containerSet = new Set();
      for (const sel of ['[role="dialog"]', '[aria-modal="true"]', '[role="menu"]', '[role="listbox"]', '[role="tree"]', 'aside', 'nav', '[role="navigation"]']) {
        for (const c of document.querySelectorAll(sel)) {
          if (isVis(c, 80, 80)) containerSet.add(c);
        }
      }
      for (const el of document.querySelectorAll('div, section, ul')) {
        if (!isVis(el, 100, 120)) continue;
        if (chatMainCol && (el === chatMainCol || chatMainCol.contains(el))) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 480 && r.left < winW * 0.55 && r.height >= 140) {
          try {
            const st = getComputedStyle(el);
            if (/(auto|scroll|overlay)/.test(st.overflowY || '') || st.position === 'fixed' || st.position === 'absolute' || (r.left <= 36 && r.width <= 320 && r.height >= winH * 0.45)) {
              containerSet.add(el);
            }
          } catch (_) {}
        }
      }

      const rowCandidates = [];
      const seenEls = new Set();
      const considerEl = (el, inDialogOrDrawer) => {
        if (!el || seenEls.has(el) || !isVis(el, 44, 24)) return;
        if (chatMainCol && chatMainCol.contains(el) && !el.closest('[role="dialog"], [aria-modal="true"], [role="menu"], aside, nav')) return;
        const r = el.getBoundingClientRect();
        if (r.height < 24 || r.height > 136 || r.width > 520) return;
        if (r.top > winH - 76 && !inDialogOrDrawer) return;
        seenEls.add(el);
        rowCandidates.push({ el, r, inDialogOrDrawer });
      };

      for (const container of containerSet) {
        const inDialog = Boolean(container.matches('[role="dialog"], [aria-modal="true"], [role="menu"], [role="listbox"]'));
        for (const el of container.querySelectorAll('a[href], button, [role="button"], [role="listitem"], [role="option"], [role="menuitem"], [role="treeitem"], [tabindex="0"], li')) {
          considerEl(el, inDialog);
        }
        for (const el of container.querySelectorAll('div')) {
          if (seenEls.has(el) || !isVis(el, 84, 28)) continue;
          const r = el.getBoundingClientRect();
          if (r.height < 28 || r.height > 116 || r.width > 460) continue;
          try {
            if (getComputedStyle(el).cursor === 'pointer') considerEl(el, inDialog);
          } catch (_) {}
        }
      }
      // Also sweep left-rail interactive items directly (even if parent container is a plain static flex div)
      const leftRailLimit = Math.min(340, winW * 0.42);
      for (const el of document.querySelectorAll('a[href], button, [role="button"], [role="listitem"], [role="menuitem"], [role="treeitem"], [tabindex="0"]')) {
        if (seenEls.has(el) || !isVis(el, 44, 24)) continue;
        const r = el.getBoundingClientRect();
        if (r.left < leftRailLimit && r.right <= leftRailLimit + 100 && r.height >= 24 && r.height <= 96) {
          considerEl(el, false);
        }
      }
      for (const a of document.querySelectorAll('a[href*="/c/"], a[href*="/chat/"], a[href*="/thread"], a[href*="/side"], a[href*="/conversation"], a[href*="/space"], a[href*="/spaces/"]')) {
        considerEl(a, true);
      }

      // Keep leaf rows only
      const leafCandidates = rowCandidates.filter((c) => !rowCandidates.some((o) => o.el !== c.el && c.el.contains(o.el) && o.r.height >= 26));

      // Helper: detect nearest section heading or ancestor semantic clue ("空间" vs "旁聊")
      const findSectionHint = (el) => {
        let cur = el;
        for (let depth = 0; cur && cur !== document.body && depth < 6; depth++) {
          const meta = [
            cur.getAttribute('aria-label') || '',
            cur.getAttribute('data-testid') || '',
            typeof cur.className === 'string' ? cur.className : '',
          ].join(' ');
          if (/\b(?:spaces?|workspace|canvas|docs?)\b/i.test(meta)) return 'space';
          if (/\b(?:side[-_]?chats?|threads?|conversations?)\b/i.test(meta)) return 'side_chat';

          let sib = cur.previousElementSibling;
          let sibSteps = 0;
          while (sib && sibSteps < 4) {
            const sr = sib.getBoundingClientRect();
            if (sr.height > 0 && sr.height <= 48) {
              const sTxt = cleanLine(sib.innerText || sib.getAttribute('aria-label') || '');
              if (sTxt && sTxt.length <= 24) {
                if (SPACE_HEADING_RE.test(sTxt)) return 'space';
                if (SIDE_HEADING_RE.test(sTxt)) return 'side_chat';
              }
            }
            sib = sib.previousElementSibling;
            sibSteps++;
          }
          cur = cur.parentElement;
        }
        return '';
      };

      const parsedRows = [];
      let mainRailLeft = null;
      for (const { el, r, inDialogOrDrawer } of leafCandidates) {
        const { fullHref, pathname } = parseHref(el);
        const aria = cleanLine(el.getAttribute('aria-label') || el.getAttribute('title') || '');
        const textLines = (el.innerText || '').split(/\r?\n/).map(cleanLine).filter(Boolean);
        const title = (textLines[0] || aria || '').slice(0, 72);
        const preview = textLines.length > 1 ? textLines.slice(1).join(' · ').slice(0, 96) : '';
        if (!title) continue;
        if (NEW_THREAD_RE.test(title) || NEW_THREAD_RE.test(aria)) {
          if (!newSideChatLabel) newSideChatLabel = title || aria;
          continue;
        }
        if (NEW_SPACE_RE.test(title) || NEW_SPACE_RE.test(aria)) {
          if (!newSpaceLabel) newSpaceLabel = title || aria;
          continue;
        }
        if (TRIGGER_OR_CHROME_RE.test(title)) continue;
        if (FEED_RE.test(title) || /^\/(?:feed|activity|updates|discover)$/i.test(pathname)) {
          if (mainRailLeft === null && r.left < 240) mainRailLeft = r.left;
          addNavTab(title, fullHref, pathname, pathname === curPath, false);
          continue;
        }
        if (/^\/(?:settings|inbox|mail|media|apps|tools|computer|profile|account)$/i.test(pathname)) continue;
        if (NAV_SECTION_RE.test(title) && !MAIN_CHAT_RE.test(title)) continue;

        const isActive =
          el.getAttribute('aria-current') === 'page' ||
          el.getAttribute('aria-selected') === 'true' ||
          el.getAttribute('data-active') === 'true' ||
          el.getAttribute('data-state') === 'active' ||
          (pathname && pathname === curPath && pathname !== '/');
        const hasUnread = Boolean(
          el.querySelector('[class*="unread" i], [class*="dot" i], [class*="badge" i], [data-unread="true"]') ||
          /未读|unread/i.test(aria + ' ' + preview)
        );

        let kind = '';
        if (MAIN_CHAT_RE.test(title) || pathname === '/') {
          kind = 'main';
          if (r.left < 240) mainRailLeft = r.left;
        } else if (/^\/(?:spaces?|canvas|docs?|notes?|boards?|workspaces?|projects?)(?:\/|$)/i.test(pathname)) {
          kind = 'space';
        } else if (/^\/(?:c|chat|chats|side|side-chat|sidechat|thread|threads|conversation|conversations|dm)\//i.test(pathname)) {
          kind = 'side_chat';
        } else if (/未读更新|unread/i.test(preview)) {
          kind = 'side_chat';
        } else {
          kind = findSectionHint(el);
        }
        if (!kind) {
          if (/空间/.test(title) || /^(?:点子|目标|备忘|待办|日程|Ideas|Goals|Notes|Tasks)$/i.test(title)) {
            kind = 'space';
          }
        }

        const colBucket = Math.round(r.left / 70);
        parsedRows.push({
          el,
          r,
          colBucket,
          inDialogOrDrawer,
          kind,
          item: {
            id: pathname || ('item_' + parsedRows.length),
            title,
            preview,
            href: fullHref,
            active: Boolean(isActive),
            unread: Boolean(hasUnread),
          },
        });
      }

      // Column propagation:
      // 1) Anything in the primary left-rail column (not inside a popped-out Side Chat dialog) is a Space!
      // 2) ONLY items explicitly inside a Side Chat drawer/section or matching side-chat URLs are Side Chats!
      //    NEVER default unknown left-sidebar items to side_chat (prevents Spaces from leaking into 旁聊!).
      const colStats = new Map();
      for (const row of parsedRows) {
        if (row.kind !== 'space' && row.kind !== 'side_chat') continue;
        const st = colStats.get(row.colBucket) || { space: 0, side_chat: 0 };
        st[row.kind] += 1;
        colStats.set(row.colBucket, st);
      }
      for (const row of parsedRows) {
        if (row.kind) continue;
        if (row.inDialogOrDrawer) {
          // Check if the dialog/drawer heading says "旁聊" / "Side chat" vs "空间" / "Spaces"
          const dlg = row.el.closest('[role="dialog"], [aria-modal="true"], [role="menu"], [role="listbox"]');
          const dlgHead = dlg ? cleanLine((dlg.innerText || '').slice(0, 120)) : '';
          if (SPACE_HEADING_RE.test(dlgHead) && !SIDE_HEADING_RE.test(dlgHead)) {
            row.kind = 'space';
          } else if (SIDE_HEADING_RE.test(dlgHead)) {
            row.kind = 'side_chat';
          } else {
            row.kind = 'space';
          }
          continue;
        }
        if (mainRailLeft !== null) {
          if (Math.abs(row.r.left - mainRailLeft) <= 48) {
            row.kind = 'space';
            continue;
          }
          if (row.r.left > mainRailLeft + 60) {
            const st = colStats.get(row.colBucket);
            row.kind = (st && st.side_chat > 0) ? 'side_chat' : 'space';
            continue;
          }
        }
        const st = colStats.get(row.colBucket);
        if (st && st.side_chat > 0 && st.space === 0) row.kind = 'side_chat';
        else row.kind = 'space';
      }

      const sortRows = (arr) => arr.sort((a, b) => (a.colBucket !== b.colBucket ? a.colBucket - b.colBucket : a.r.top - b.r.top));

      let mainChat = null;
      const sideChats = [];
      const spaces = [];
      const seenSide = new Set();
      const seenSpace = new Set();

      for (const row of sortRows(parsedRows)) {
        const key = (row.item.href || row.item.title).toLowerCase();
        if (row.kind === 'main') {
          if (!mainChat) mainChat = { ...row.item, isSideChat: false, kind: 'main' };
        } else if (row.kind === 'space') {
          if (seenSpace.has(key)) continue;
          seenSpace.add(key);
          spaces.push({ ...row.item, isSideChat: false, kind: 'space' });
        } else {
          if (seenSide.has(key)) continue;
          seenSide.add(key);
          sideChats.push({ ...row.item, isSideChat: true, kind: 'side_chat' });
        }
      }

      const pureSideChats = sideChats.filter((c) => !seenSpace.has((c.href || c.title).toLowerCase()));
      const threads = [];
      if (mainChat) threads.push(mainChat);
      threads.push(...pureSideChats);

      return JSON.stringify({
        ok: true,
        url: location.href,
        title: (document.title || 'Muse').replace(/\s*[-|·]\s*Muse.*$/i, '').trim() || 'Muse',
        mainChat,
        threads: threads.slice(0, 40),
        sideChats: pureSideChats.slice(0, 40),
        spaces: spaces.slice(0, 40),
        navTabs: navTabs.slice(0, 12),
        newSideChatLabel,
        newSpaceLabel,
      });
    } catch (err) {
      return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
    }
  })();
  """#

  static let relayOpenMuseSettingsJs: String = #"""
  (() => {
    try {
      const isVis = (el, minW = 14, minH = 14) => {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        if (r.width < minW || r.height < minH) return false;
        try {
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return false;
        } catch (_) {}
        return true;
      };
      const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
      const SET_RE = /^(?:设置|偏好设置|账号设置|账户设置|通用设置|Settings|Preferences|Account\s*settings)$/i;
      const MORE_RE = /^(?:更多|菜单|个人|账号|账户|我的|Menu|More|Profile|Account)$/i;

      // Already inside settings page or settings dialog?
      if (/\/settings\b/i.test(location.pathname)) {
        return JSON.stringify({ ok: true, alreadyOpen: true, method: 'url' });
      }
      const openDialog = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]')).find((d) => {
        if (!isVis(d, 200, 180)) return false;
        const txt = (d.innerText || '').slice(0, 400);
        return /(?:设置|订阅|账号|通用|Settings|Subscription|Account|Preferences)/i.test(txt);
      });
      if (openDialog) {
        return JSON.stringify({ ok: true, alreadyOpen: true, method: 'dialog' });
      }

      const els = Array.from(document.querySelectorAll('a, button, [role="button"], [role="menuitem"], [role="tab"]'))
        .filter((el) => isVis(el, 18, 18));

      // 1) Direct Settings link or button
      const directSet = els.find((el) => {
        const href = (el.getAttribute('href') || '').toLowerCase();
        const txt = clean((el.innerText || '').split(/\r?\n/)[0] || '');
        const aria = clean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
        return href.includes('/settings') || SET_RE.test(txt) || SET_RE.test(aria);
      });
      if (directSet) {
        directSet.click();
        return JSON.stringify({ ok: true, clicked: true, method: 'direct_settings' });
      }

      // 2) Bottom-right menu/settings button ("=" or gear icon in Muse's bottom nav, or profile button)
      const winW = window.innerWidth || 1000;
      const winH = window.innerHeight || 800;
      const moreBtn = els.find((el) => {
        const txt = clean((el.innerText || '').split(/\r?\n/)[0] || '');
        const aria = clean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
        return MORE_RE.test(txt) || MORE_RE.test(aria);
      }) || els
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.top > winH - 96 && r.right > winW - 110 && r.width <= 84 && r.height <= 72;
        })
        .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];

      if (moreBtn) {
        moreBtn.click();
        return JSON.stringify({ ok: true, clicked: true, needsSecondClick: true, method: 'more_menu' });
      }

      // 3) Fallback to /settings route
      location.href = 'https://muse.ai/settings';
      return JSON.stringify({ ok: true, navigated: true, method: 'fallback_url' });
    } catch (err) {
      return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
    }
  })();
  """#

  static func buildRelayClickItemJs(href: String?, label: String?) -> String {
    let hrefJson = jsonString(href ?? "")
    let labelJson = jsonString(label ?? "")
    return """
    (() => {
      try {
        const targetHref = \(hrefJson).trim();
        const targetLabel = \(labelJson).trim().toLowerCase();
        const clean = (s) => String(s || '').replace(/\\s+/g, ' ').trim().toLowerCase();
        const isVis = (el) => {
          if (!el || !el.isConnected) return false;
          const r = el.getBoundingClientRect();
          return r.width >= 12 && r.height >= 12;
        };

        if (targetHref) {
          for (const a of document.querySelectorAll('a[href]')) {
            try {
              const u = new URL(a.getAttribute('href') || '', location.origin);
              if (u.href === targetHref || u.pathname === new URL(targetHref, location.origin).pathname) {
                a.click();
                return JSON.stringify({ ok: true, method: 'click_href', href: u.href });
              }
            } catch (_) {}
          }
          try {
            const u = new URL(targetHref, location.origin);
            if (u.hostname === 'muse.ai' || u.hostname.endsWith('.muse.ai')) {
              location.href = u.href;
              return JSON.stringify({ ok: true, method: 'navigate', href: u.href });
            }
          } catch (_) {}
        }

        if (targetLabel) {
          const scopes = [
            ...Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"], [role="menu"], [role="listbox"]')).filter(isVis),
            document
          ];
          const sel = 'a, button, [role="button"], [role="menuitem"], [role="option"], [role="tab"], [role="listitem"], [role="treeitem"], [role="switch"], [tabindex="0"], li, div';
          for (const scope of scopes) {
            const els = Array.from(scope.querySelectorAll(sel)).filter(isVis);
            // Exact match on first line or aria-label first, then substring match
            let hit = null;
            for (const el of els) {
              if (el.tagName === 'DIV') {
                const r = el.getBoundingClientRect();
                if (r.height > 140) continue;
                try { if (getComputedStyle(el).cursor !== 'pointer' && !el.querySelector('input[type="checkbox"], [role="switch"]')) continue; } catch (_) { continue; }
              }
              const firstLine = clean((el.innerText || '').split(/\\r?\\n/)[0] || '');
              const aria = clean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
              if (firstLine === targetLabel || aria === targetLabel) { hit = el; break; }
            }
            if (!hit) {
              for (const el of els) {
                if (el.tagName === 'DIV') {
                  const r = el.getBoundingClientRect();
                  if (r.height > 140) continue;
                  try { if (getComputedStyle(el).cursor !== 'pointer' && !el.querySelector('input[type="checkbox"], [role="switch"]')) continue; } catch (_) { continue; }
                }
                const firstLine = clean((el.innerText || '').split(/\\r?\\n/)[0] || '');
                const aria = clean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
                if ((firstLine && firstLine.includes(targetLabel)) || (aria && aria.includes(targetLabel))) { hit = el; break; }
              }
            }
            if (hit) {
              const toggle = hit.matches('input[type="checkbox"], [role="switch"]') ? hit : hit.querySelector('input[type="checkbox"], [role="switch"]');
              if (toggle) {
                toggle.click();
                return JSON.stringify({ ok: true, method: 'click_toggle', label: targetLabel });
              }
              hit.click();
              return JSON.stringify({ ok: true, method: 'click_label', label: targetLabel });
            }
          }
        }
        return JSON.stringify({ ok: false, error: '未找到对应入口' });
      } catch (err) {
        return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
      }
    })();
    """
  }

  static let relayReadSectionViewJs: String = #"""
  (() => {
    try {
      const isVis = (el, minW = 16, minH = 14) => {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        if (r.width < minW || r.height < minH) return false;
        try {
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return false;
        } catch (_) {}
        return true;
      };
      const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
      const winH = window.innerHeight || 800;

      // Prefer an open modal dialog (e.g. Muse Settings modal) if visible; otherwise <main>
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]'))
        .filter((d) => isVis(d, 220, 160))
        .sort((a, b) => (b.getBoundingClientRect().width * b.getBoundingClientRect().height) - (a.getBoundingClientRect().width * a.getBoundingClientRect().height));
      const activeDialog = dialogs[0] || null;
      const root = activeDialog || document.querySelector('main, [role="main"]') || document.body;

      // 1) Extract sub-tabs / category sidebar inside the section or settings dialog
      const tabs = [];
      const seenTabs = new Set();
      const tabEls = Array.from(root.querySelectorAll('[role="tab"], [role="tablist"] button, [role="tablist"] a, nav button, nav a, aside button, aside a'));
      for (const t of tabEls) {
        if (!isVis(t, 28, 22)) continue;
        const r = t.getBoundingClientRect();
        if (r.top > winH - 76 && !activeDialog) continue;
        const label = clean((t.innerText || '').split(/\r?\n/)[0] || t.getAttribute('aria-label') || '').slice(0, 32);
        if (!label || label.length < 2 || /^(?:关闭|Close|×|✕)$/i.test(label)) continue;
        const key = label.toLowerCase();
        if (seenTabs.has(key)) continue;
        seenTabs.add(key);
        let href = '';
        if (t.tagName === 'A' && t.getAttribute('href')) {
          try {
            const u = new URL(t.getAttribute('href'), location.origin);
            if (u.hostname === 'muse.ai' || u.hostname.endsWith('.muse.ai')) href = u.href;
          } catch (_) {}
        }
        const active = t.getAttribute('aria-selected') === 'true' || t.getAttribute('aria-current') === 'page' || t.getAttribute('data-state') === 'active' || t.getAttribute('data-active') === 'true';
        tabs.push({ label, href, active });
        if (tabs.length >= 14) break;
      }

      // 2) Extract cards, setting rows, switches, and links
      const items = [];
      const seen = new Set();
      const cardEls = Array.from(root.querySelectorAll('a[href], [role="listitem"], [role="switch"], input[type="checkbox"], [role="button"], article, section > div, li, label'));
      for (const el of cardEls) {
        if (!isVis(el, 48, 24)) continue;
        if (!activeDialog && el.closest('nav, aside, header, footer')) continue;
        if (activeDialog && el.closest('[role="tablist"]')) continue;
        const row = (el.matches('input[type="checkbox"], [role="switch"]') && el.parentElement) ? (el.closest('label, li, [role="listitem"], div') || el.parentElement) : el;
        const r = row.getBoundingClientRect();
        if (r.height < 24 || r.height > 260) continue;
        const lines = (row.innerText || '').split(/\r?\n/).map(clean).filter(Boolean);
        if (lines.length === 0) continue;
        const title = lines[0].slice(0, 80);
        if (title.length < 2 || /^(?:关闭|Close|×|✕)$/i.test(title)) continue;
        if (seenTabs.has(title.toLowerCase()) && !row.querySelector('input[type="checkbox"], [role="switch"]')) continue;
        const subtitle = lines.slice(1, 4).join(' · ').slice(0, 160);
        let href = '';
        const linkEl = row.tagName === 'A' ? row : row.querySelector('a[href]');
        if (linkEl) {
          try {
            const u = new URL(linkEl.getAttribute('href') || '', location.origin);
            if (u.hostname === 'muse.ai' || u.hostname.endsWith('.muse.ai')) href = u.href;
          } catch (_) {}
        }
        const toggle = row.matches('input[type="checkbox"], [role="switch"]') ? row : row.querySelector('input[type="checkbox"], [role="switch"]');
        const isToggle = Boolean(toggle);
        const checked = isToggle ? Boolean(toggle.checked || toggle.getAttribute('aria-checked') === 'true') : false;
        const key = (title + '|' + href).toLowerCase();
        if (seen.has(key)) continue;
        if (row.querySelectorAll('a[href]').length > 2 && !href) continue;
        seen.add(key);
        items.push({ title, subtitle, href, isToggle, checked });
        if (items.length >= 32) break;
      }

      // 3) Top-level action buttons inside view
      const actions = [];
      const seenAct = new Set();
      for (const btn of root.querySelectorAll('button, [role="button"]')) {
        if (!isVis(btn, 28, 22)) continue;
        if (!activeDialog && btn.closest('nav, aside')) continue;
        if (btn.closest('[role="tablist"]')) continue;
        const label = clean(btn.innerText || btn.getAttribute('aria-label') || '').slice(0, 36);
        if (!label || label.length < 2 || /^(?:关闭|Close|×|✕)$/i.test(label)) continue;
        if (seenAct.has(label.toLowerCase()) || seenTabs.has(label.toLowerCase())) continue;
        seenAct.add(label.toLowerCase());
        actions.push({ label });
        if (actions.length >= 10) break;
      }

      // 4) Also include Muse's global top-level nav links so phone can switch between Spaces/Inbox/Media/Apps/Settings
      const navTabs = [];
      const seenNav = new Set();
      const NAV_RE = /^(?:对话|主聊|空间|Spaces|工作台|电脑|Computer|邮件|收件箱|Inbox|Mail|媒体|视频|Media|应用|插件|工具|连接|Apps|Tools|设置|Settings)$/i;
      for (const el of document.querySelectorAll('nav a, nav button, aside a, aside button, [role="navigation"] a, [role="navigation"] button, a[href^="/"]')) {
        if (!isVis(el, 18, 18)) continue;
        const hrefRaw = el.getAttribute('href') || '';
        let fullHref = '', pathname = '';
        if (hrefRaw && !hrefRaw.startsWith('#') && !hrefRaw.startsWith('javascript:')) {
          try {
            const u = new URL(hrefRaw, location.origin);
            if (u.hostname === 'muse.ai' || u.hostname.endsWith('.muse.ai')) {
              fullHref = u.href;
              pathname = (u.pathname || '/').replace(/\/+$/, '') || '/';
            }
          } catch (_) {}
        }
        const label = clean((el.innerText || '').split(/\r?\n/)[0] || el.getAttribute('aria-label') || el.getAttribute('title') || '').slice(0, 28);
        const isKnown = /^\/(?:spaces|settings|inbox|mail|media|apps|tools|computer|files|memory)$/.test(pathname);
        if (!NAV_RE.test(label) && !isKnown) continue;
        if (pathname === '/' || /^(?:对话|主聊)$/i.test(label)) continue;
        const key = (pathname || label).toLowerCase();
        if (seenNav.has(key)) continue;
        seenNav.add(key);
        navTabs.push({ label: label || pathname.replace(/^\//, ''), href: fullHref, pathname, active: pathname && location.pathname.startsWith(pathname) });
        if (navTabs.length >= 10) break;
      }

      const summaryParts = [];
      const mainSummary = (root.innerText || '')
        .split(/\r?\n/)
        .map(clean)
        .filter((l) => l.length >= 2)
        .slice(0, 28)
        .join('\n');
      if (mainSummary) summaryParts.push(mainSummary);

      // 5) Inspect visible iframes (Muse Spaces often render custom interactive mini-apps inside iframes!)
      let hasIframe = false;
      let hasCrossOriginIframe = false;
      let primaryIframeRect = null;
      const winW = window.innerWidth || 1000;
      const iframes = Array.from(document.querySelectorAll('iframe')).filter((f) => isVis(f, 180, 140));
      for (const f of iframes) {
        hasIframe = true;
        const fr = f.getBoundingClientRect();
        if (!primaryIframeRect || (fr.width * fr.height > primaryIframeRect.w * primaryIframeRect.h)) {
          primaryIframeRect = {
            x: Math.max(0, Math.round(fr.left)),
            y: Math.max(0, Math.round(fr.top)),
            w: Math.max(100, Math.round(Math.min(winW - Math.max(0, fr.left), fr.width))),
            h: Math.max(100, Math.round(Math.min(winH - Math.max(0, fr.top), fr.height))),
          };
        }
        try {
          const doc = f.contentDocument;
          if (!doc || !doc.body) {
            hasCrossOriginIframe = true;
            continue;
          }
          const iText = (doc.body.innerText || '')
            .split(/\r?\n/)
            .map(clean)
            .filter((l) => l.length >= 2)
            .slice(0, 28)
            .join('\n');
          if (iText) summaryParts.push(iText);
          if (items.length < 24) {
            for (const el of doc.querySelectorAll('a[href], button, [role="button"], [role="listitem"], article, li, h2, h3')) {
              const r = el.getBoundingClientRect();
              if (r.width < 36 || r.height < 20 || r.height > 240) continue;
              const lines = (el.innerText || '').split(/\r?\n/).map(clean).filter(Boolean);
              if (!lines.length) continue;
              const title = lines[0].slice(0, 80);
              if (title.length < 2) continue;
              const subtitle = lines.slice(1, 4).join(' · ').slice(0, 160);
              const key = ('iframe|' + title).toLowerCase();
              if (seen.has(key)) continue;
              seen.add(key);
              items.push({ title, subtitle, href: '', isToggle: false, checked: false });
              if (items.length >= 32) break;
            }
          }
        } catch (_) {
          hasCrossOriginIframe = true;
        }
      }

      // Compute clean Space content cropRect (excludes desktop left sidebar rail so phone view is full-bleed)
      let cropRect = { x: 0, y: 0, w: Math.round(winW), h: Math.round(winH) };
      if (activeDialog) {
        const dr = activeDialog.getBoundingClientRect();
        if (dr.width >= 240 && dr.height >= 200) {
          cropRect = {
            x: Math.max(0, Math.round(dr.left)),
            y: Math.max(0, Math.round(dr.top)),
            w: Math.max(200, Math.round(Math.min(winW - Math.max(0, dr.left), dr.width))),
            h: Math.max(200, Math.round(Math.min(winH - Math.max(0, dr.top), dr.height))),
          };
        }
      } else {
        const mainEl = document.querySelector('main, [role="main"]');
        const mr = mainEl && isVis(mainEl, 240, 200) ? mainEl.getBoundingClientRect() : null;
        if (mr && mr.width >= winW * 0.42 && mr.height >= winH * 0.45) {
          cropRect = {
            x: Math.max(0, Math.round(mr.left)),
            y: Math.max(0, Math.round(mr.top)),
            w: Math.max(200, Math.round(Math.min(winW - Math.max(0, mr.left), mr.width))),
            h: Math.max(200, Math.round(Math.min(winH - Math.max(0, mr.top), mr.height))),
          };
        } else if (primaryIframeRect && primaryIframeRect.w >= winW * 0.38 && primaryIframeRect.h >= winH * 0.38) {
          cropRect = primaryIframeRect;
        } else {
          // Detect visible left sidebar width and crop to the right of it
          let sideRight = 0;
          for (const el of document.querySelectorAll('aside, nav, [role="navigation"]')) {
            if (!isVis(el, 48, 220)) continue;
            const r = el.getBoundingClientRect();
            if (r.left <= 24 && r.right >= 52 && r.right <= winW * 0.36 && r.height >= winH * 0.55) {
              sideRight = Math.max(sideRight, Math.round(r.right));
            }
          }
          if (sideRight > 0 && winW - sideRight >= 300) {
            cropRect = { x: sideRight, y: 0, w: Math.round(winW - sideRight), h: Math.round(winH) };
          }
        }
      }

      const summaryText = summaryParts.join('\n\n').slice(0, 1800);
      const headingEl = activeDialog ? activeDialog.querySelector('h1, h2, h3') : document.querySelector('main h1, main h2');
      const viewTitle = clean((headingEl && headingEl.innerText) || document.title || 'Muse').replace(/\s*[-|·]\s*Muse.*$/i, '').trim() || 'Muse';

      return JSON.stringify({
        ok: true,
        isDialog: Boolean(activeDialog),
        title: viewTitle,
        url: location.href,
        tabs,
        items,
        actions,
        navTabs,
        summaryText,
        hasIframe,
        hasCrossOriginIframe,
        cropRect,
        viewport: { w: Math.round(winW), h: Math.round(winH) },
      });
    } catch (err) {
      return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
    }
  })();
  """#

  static func buildRelayTapPointJs(x: Double, y: Double) -> String {
    return """
    (() => {
      try {
        const vx = \(x);
        const vy = \(y);
        const deepPoint = (root, px, py) => {
          let el = root.elementFromPoint(px, py);
          let guard = 0;
          while (el && el.shadowRoot && guard++ < 8) {
            const inner = el.shadowRoot.elementFromPoint(px, py);
            if (!inner || inner === el) break;
            el = inner;
          }
          return el;
        };
        const hit = deepPoint(document, vx, vy);
        if (!hit) return JSON.stringify({ ok: false, error: '点击位置超出页面范围' });
        let iframeHit = hit.tagName === 'IFRAME' ? hit : null;
        if (!iframeHit && typeof document.elementsFromPoint === 'function') {
          const stack = document.elementsFromPoint(vx, vy) || [];
          const interactiveTop = hit.closest('a, button, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], input, textarea, label');
          if (!interactiveTop) {
            iframeHit = stack.find((el) => el && el.tagName === 'IFRAME') || null;
          }
        }
        if (iframeHit) {
          const ir = iframeHit.getBoundingClientRect();
          const ix = vx - ir.left;
          const iy = vy - ir.top;
          try {
            const doc = iframeHit.contentDocument;
            if (doc) {
              const inner = deepPoint(doc, ix, iy);
              if (inner) {
                const target = inner.closest('a, button, [role="button"], [role="tab"], input, label, [tabindex]') || inner;
                const opts = { bubbles: true, cancelable: true, view: iframeHit.contentWindow || window, clientX: ix, clientY: iy };
                try { target.dispatchEvent(new PointerEvent('pointerdown', opts)); } catch (_) {}
                try { target.dispatchEvent(new MouseEvent('mousedown', opts)); } catch (_) {}
                try { target.dispatchEvent(new PointerEvent('pointerup', opts)); } catch (_) {}
                try { target.dispatchEvent(new MouseEvent('mouseup', opts)); } catch (_) {}
                if (typeof target.focus === 'function') { try { target.focus(); } catch (_) {} }
                target.click();
                return JSON.stringify({ ok: true, method: 'iframe_dom_click', tag: target.tagName });
              }
            }
          } catch (_) {}
          try {
            if (iframeHit.contentWindow) {
              iframeHit.contentWindow.postMessage({ type: '__muse_mirror_tap__', x: ix, y: iy }, '*');
              return JSON.stringify({ ok: true, method: 'iframe_postmessage', hitCrossOriginIframe: true, x: vx, y: vy });
            }
          } catch (_) {}
          return JSON.stringify({ ok: false, hitCrossOriginIframe: true, x: vx, y: vy });
        }
        const target = hit.closest('a, button, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], input, textarea, label, [tabindex]') || hit;
        const opts = { bubbles: true, cancelable: true, view: window, clientX: vx, clientY: vy };
        try { target.dispatchEvent(new PointerEvent('pointerdown', opts)); } catch (_) {}
        try { target.dispatchEvent(new MouseEvent('mousedown', opts)); } catch (_) {}
        try { target.dispatchEvent(new PointerEvent('pointerup', opts)); } catch (_) {}
        try { target.dispatchEvent(new MouseEvent('mouseup', opts)); } catch (_) {}
        if (typeof target.focus === 'function') { try { target.focus(); } catch (_) {} }
        if (typeof target.click === 'function') target.click();
        return JSON.stringify({ ok: true, method: 'dom_click', tag: target.tagName });
      } catch (err) {
        return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
      }
    })();
    """
  }

  static func buildRelayScrollSpaceJs(x: Double, y: Double, deltaY: Double) -> String {
    return """
    (() => {
      try {
        const vx = \(x);
        const vy = \(y);
        const dy = \(deltaY);
        const deepPoint = (root, px, py) => {
          let el = root.elementFromPoint(px, py);
          let guard = 0;
          while (el && el.shadowRoot && guard++ < 8) {
            const inner = el.shadowRoot.elementFromPoint(px, py);
            if (!inner || inner === el) break;
            el = inner;
          }
          return el;
        };
        const scrollNearest = (startEl, win) => {
          let cur = startEl;
          while (cur && cur !== win.document.documentElement) {
            try {
              const st = win.getComputedStyle(cur);
              if (/(auto|scroll|overlay)/.test(st.overflowY || '') && cur.scrollHeight > cur.clientHeight + 16) {
                const before = cur.scrollTop;
                cur.scrollBy({ top: dy, behavior: 'instant' });
                if (Math.abs(cur.scrollTop - before) > 2) return true;
              }
            } catch (_) {}
            cur = cur.parentElement;
          }
          const se = win.document.scrollingElement || win.document.documentElement;
          if (se && se.scrollHeight > se.clientHeight + 12) {
            const before = se.scrollTop;
            win.scrollBy(0, dy);
            return Math.abs(se.scrollTop - before) > 2;
          }
          return false;
        };
        const hit = deepPoint(document, vx, vy);
        let iframeHit = hit && hit.tagName === 'IFRAME' ? hit : null;
        if (!iframeHit && typeof document.elementsFromPoint === 'function') {
          const stack = document.elementsFromPoint(vx, vy) || [];
          iframeHit = stack.find((el) => el && el.tagName === 'IFRAME') || null;
        }
        let scrolledIframe = false;
        if (iframeHit) {
          const ir = iframeHit.getBoundingClientRect();
          const ix = vx - ir.left;
          const iy = vy - ir.top;
          try {
            const doc = iframeHit.contentDocument;
            const iWin = iframeHit.contentWindow;
            if (doc && iWin) {
              const inner = deepPoint(doc, ix, iy) || doc.body;
              scrolledIframe = scrollNearest(inner, iWin);
            }
          } catch (_) {}
          if (!scrolledIframe) {
            try {
              if (iframeHit.contentWindow) {
                iframeHit.contentWindow.postMessage({ type: '__muse_mirror_scroll__', x: ix, y: iy, deltaY: dy }, '*');
                scrolledIframe = true;
              }
            } catch (_) {}
          }
        }
        // Also try scrolling the outer main frame container (in case the iframe is full-height inside a scrollable wrapper!)
        const scrolledOuter = scrollNearest(hit || document.querySelector('main, [role="main"]') || document.body, window);
        if (!scrolledOuter && !scrolledIframe) {
          const scrollers = Array.from(document.querySelectorAll('main, [role="main"], div, section'))
            .filter((el) => {
              const r = el.getBoundingClientRect();
              if (r.width < 200 || r.height < 180) return false;
              try {
                const st = getComputedStyle(el);
                return /(auto|scroll|overlay)/.test(st.overflowY || '') && el.scrollHeight > el.clientHeight + 24;
              } catch (_) { return false; }
            })
            .sort((a, b) => (b.scrollHeight - b.clientHeight) - (a.scrollHeight - a.clientHeight));
          if (scrollers[0]) scrollers[0].scrollBy({ top: dy, behavior: 'instant' });
          else window.scrollBy(0, dy);
        }
        return JSON.stringify({ ok: true, method: scrolledIframe ? 'iframe_and_outer_scroll' : 'dom_scroll' });
      } catch (err) {
        return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
      }
    })();
    """
  }

  /// Injected into ALL child iframes (`forMainFrameOnly: false`) so even cross-origin / sandboxed
  /// Muse Space mini-apps can export their real rendered HTML/CSS/links & receive remote clicks!
  static func spaceChildFrameBridgeJs(accountId: String) -> String {
    let accJson = jsonString(accountId)
    return """
    (() => {
      try {
        if (window.self === window.top) return;
        if (window.__museSpaceChildBridgeInstalled) return;
        window.__museSpaceChildBridgeInstalled = true;
        const ACC_ID = \(accJson);

        const isHiddenNode = (el) => {
          if (!el || el.nodeType !== 1) return false;
          const tag = el.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE' || tag === 'LINK' || tag === 'META') return false;
          try {
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.02) return true;
            const r = el.getBoundingClientRect();
            const cls = typeof el.className === 'string' ? el.className : '';
            if (/\\bsr-only\\b/.test(cls)) return true;
            if (r.width <= 2 && r.height <= 2 && (st.overflow === 'hidden' || st.clip === 'rect(0px, 0px, 0px, 0px)' || (st.clipPath && st.clipPath.includes('50%')))) {
              return true;
            }
          } catch (_) {}
          return false;
        };

        const collectLinks = () => {
          const out = [];
          const seen = new Set();
          for (const lk of document.querySelectorAll('link[rel~="stylesheet"][href]')) {
            try {
              const u = new URL(lk.getAttribute('href') || '', location.href);
              if ((u.protocol === 'https:' || u.protocol === 'http:') && !seen.has(u.href)) {
                seen.add(u.href);
                out.push(u.href);
                if (out.length >= 16) break;
              }
            } catch (_) {}
          }
          return out;
        };

        const collectCss = () => {
          const chunks = [];
          let total = 0;
          const MAX_CSS = 150000;
          const appendCss = (raw) => {
            if (!raw || total >= MAX_CSS) return;
            // Strip huge base64 @font-face data URIs so layout/utility rules never get truncated
            const cleaned = raw.replace(/@font-face\\s*\\{[^}]*data:[^}]*\\}/gi, '');
            if (!cleaned) return;
            if (total + cleaned.length > MAX_CSS) {
              chunks.push(cleaned.slice(0, MAX_CSS - total));
              total = MAX_CSS;
            } else {
              chunks.push(cleaned);
              total += cleaned.length;
            }
          };
          for (const st of document.querySelectorAll('style')) {
            appendCss((st.textContent || '').trim());
            if (total >= MAX_CSS) break;
          }
          if (total < MAX_CSS) {
            try {
              for (const sheet of Array.from(document.styleSheets || [])) {
                if (sheet.ownerNode && sheet.ownerNode.tagName === 'STYLE') continue;
                try {
                  const rules = Array.from(sheet.cssRules || []).map((r) => r.cssText).join('\\n');
                  appendCss(rules);
                  if (total >= MAX_CSS) break;
                } catch (_) {}
              }
            } catch (_) {}
          }
          return chunks.join('\\n');
        };

        const captureAndPost = () => {
          try {
            if (!document.body) return;
            const fw = window.innerWidth || 0;
            const fh = window.innerHeight || 0;
            if (fw > 0 && fh > 0 && (fw < 180 || fh < 140)) return;
            const bridge = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.museSpaceBridge;

            // Mark hidden / sr-only elements and snapshot readable canvases on live DOM before cloning
            const hiddenMarked = [];
            const canvasSnapshots = new Map();
            let actIdx = 0;
            let cvIdx = 0;
            for (const el of document.body.querySelectorAll('*')) {
              if (isHiddenNode(el)) {
                el.setAttribute('data-muse-strip-hidden', '1');
                hiddenMarked.push(el);
                continue;
              }
              if (el.tagName === 'CANVAS') {
                const r = el.getBoundingClientRect();
                if (r.width >= 32 && r.height >= 24 && cvIdx < 8) {
                  try {
                    const dataUrl = el.toDataURL('image/png');
                    if (dataUrl && dataUrl.length < 180000) {
                      const cid = 'cv_' + (cvIdx++);
                      el.setAttribute('data-muse-cv-id', cid);
                      canvasSnapshots.set(cid, dataUrl);
                    }
                  } catch (_) {}
                }
              }
              if (el.matches('a, button, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], input[type="checkbox"], input[type="radio"], summary, [tabindex="0"]')) {
                el.setAttribute('data-muse-act-id', 'cf_' + (actIdx++));
              }
            }

            const clone = document.body.cloneNode(true);
            for (const el of hiddenMarked) el.removeAttribute('data-muse-strip-hidden');
            for (const el of document.body.querySelectorAll('[data-muse-cv-id]')) el.removeAttribute('data-muse-cv-id');

            for (const bad of clone.querySelectorAll('[data-muse-strip-hidden="1"], script, noscript, template, iframe, object, embed')) {
              bad.remove();
            }
            for (const cv of clone.querySelectorAll('canvas[data-muse-cv-id]')) {
              const url = canvasSnapshots.get(cv.getAttribute('data-muse-cv-id') || '');
              if (url) {
                const img = document.createElement('img');
                img.src = url;
                img.style.maxWidth = '100%';
                img.style.height = 'auto';
                img.style.display = 'block';
                cv.replaceWith(img);
              }
            }
            for (const el of clone.querySelectorAll('*')) {
              for (const attr of Array.from(el.attributes || [])) {
                if (/^on/i.test(attr.name) || attr.name === 'data-muse-strip-hidden' || attr.name === 'data-muse-cv-id') {
                  el.removeAttribute(attr.name);
                }
              }
            }

            const clean = (s) => String(s || '').replace(/\\[\\[hatch_widget:[^\\]]+\\]\\]/gi, '').replace(/\\s+/g, ' ').trim();
            const visText = (clone.textContent || '').replace(/\\[\\[hatch_widget:[^\\]]+\\]\\]/gi, '').replace(/\\s+/g, ' ').trim();
            const textLen = visText.length;
            const hasVisual = Boolean(clone.querySelector('svg, img, table, article, section, [role="grid"], [role="list"], h1, h2, h3, button'));
            if (textLen < 4 && !hasVisual) return;

            let html = (clone.innerHTML || '').trim();
            // Avoid slicing mid-tag; only cap if truly enormous
            if (html.length > 180000) {
              while (clone.children.length > 1 && clone.innerHTML.length > 175000) {
                clone.removeChild(clone.lastElementChild);
              }
              html = (clone.innerHTML || '').trim();
            }
            const css = collectCss();
            const links = collectLinks();
            const summaryText = (clone.textContent || '')
              .replace(/\\[\\[hatch_widget:[^\\]]+\\]\\]/gi, '')
              .split(/\\r?\\n/)
              .map((l) => l.replace(/\\s+/g, ' ').trim())
              .filter((l) => l.length >= 2)
              .slice(0, 32)
              .join('\\n')
              .slice(0, 1800);
            const hEl = clone.querySelector('h1, h2, h3');
            const title = clean((hEl && hEl.textContent) || document.title || '');
            const htmlEl = document.documentElement;
            const htmlClass = (htmlEl && typeof htmlEl.className === 'string') ? htmlEl.className : '';
            const htmlTheme = (htmlEl && (htmlEl.getAttribute('data-theme') || htmlEl.getAttribute('data-color-scheme'))) || '';
            const htmlStyle = (htmlEl && htmlEl.getAttribute('style')) || '';
            const bodyBg = (() => { try { return getComputedStyle(document.body).backgroundColor || ''; } catch (_) { return ''; } })();
            const bodyColor = (() => { try { return getComputedStyle(document.body).color || ''; } catch (_) { return ''; } })();

            const payload = {
              accountId: ACC_ID,
              frameKey: (location.href && location.href !== 'about:blank' && location.href !== 'about:srcdoc') ? location.href : ('srcdoc_' + (document.title || fw + 'x' + fh)),
              frameW: fw,
              frameH: fh,
              url: location.href,
              baseUrl: location.href,
              title,
              html,
              css,
              links,
              htmlClass,
              htmlTheme,
              htmlStyle,
              bodyBg,
              bodyColor,
              textLen,
              visibleTextLen: textLen,
              hasVisual,
              summaryText,
              ts: Date.now(),
            };
            if (bridge) {
              try { bridge.postMessage(payload); } catch (_) {}
            }
            try {
              window.top && window.top.postMessage(Object.assign({ type: '__muse_space_child_payload__' }, payload), '*');
            } catch (_) {}
          } catch (_) {}
        };

        let mutTimer = null;
        const scheduleCapture = (delay = 360) => {
          if (mutTimer) clearTimeout(mutTimer);
          mutTimer = setTimeout(captureAndPost, delay);
        };

        window.addEventListener('message', (ev) => {
          try {
            const d = ev && ev.data;
            if (!d || typeof d !== 'object') return;
            if (d.type === '__muse_space_capture__') {
              captureAndPost();
              for (const nf of document.querySelectorAll('iframe')) {
                try { nf.contentWindow && nf.contentWindow.postMessage({ type: '__muse_space_capture__' }, '*'); } catch (_) {}
              }
            } else if (d.type === '__muse_space_act__') {
              const actId = String(d.actId || '');
              const label = String(d.label || '').trim().toLowerCase();
              let hit = actId ? document.querySelector('[data-muse-act-id="' + actId.replace(/"/g, '') + '"]') : null;
              if (!hit && label) {
                const els = Array.from(document.querySelectorAll('a, button, [role="button"], [role="tab"], [role="switch"], label'));
                hit = els.find((el) => String(el.innerText || el.getAttribute('aria-label') || '').trim().toLowerCase() === label)
                  || els.find((el) => String(el.innerText || el.getAttribute('aria-label') || '').trim().toLowerCase().includes(label));
              }
              if (hit) {
                const toggle = hit.matches('input[type="checkbox"], [role="switch"]') ? hit : hit.querySelector('input[type="checkbox"], [role="switch"]');
                if (toggle) toggle.click();
                else hit.click();
                scheduleCapture(420);
              } else {
                for (const nf of document.querySelectorAll('iframe')) {
                  try { nf.contentWindow && nf.contentWindow.postMessage(d, '*'); } catch (_) {}
                }
              }
            }
          } catch (_) {}
        });

        try {
          if (typeof MutationObserver === 'function' && document.documentElement) {
            const obs = new MutationObserver(() => scheduleCapture(420));
            obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
          }
        } catch (_) {}
        window.addEventListener('load', () => scheduleCapture(220));
        scheduleCapture(220);
        setTimeout(captureAndPost, 900);
        setTimeout(captureAndPost, 2200);
      } catch (_) {}
    })();
    """
  }

  /// Captures the active Space's rendered HTML + CSS + <link> stylesheets (from same-origin iframe,
  /// postMessage child iframe, or main right-hand pane, strictly stripping .sr-only / hidden nodes,
  /// Muse's left icon rail, and duplicate top bar) AND broadcasts capture to all child iframes.
  static let relayCaptureSpaceHtmlJs: String = #"""
  (() => {
    try {
      const winW = window.innerWidth || 1000;
      const winH = window.innerHeight || 800;
      const isVis = (el, minW = 16, minH = 16) => {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        if (r.width < minW || r.height < minH) return false;
        try {
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return false;
        } catch (_) {}
        return true;
      };
      const isHiddenNode = (el) => {
        if (!el || el.nodeType !== 1) return false;
        const tag = el.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE' || tag === 'LINK' || tag === 'META') return false;
        try {
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.02) return true;
          const r = el.getBoundingClientRect();
          const cls = typeof el.className === 'string' ? el.className : '';
          if (/\bsr-only\b/.test(cls)) return true;
          if (r.width <= 2 && r.height <= 2 && (st.overflow === 'hidden' || st.clip === 'rect(0px, 0px, 0px, 0px)' || (st.clipPath && st.clipPath.includes('50%')))) {
            return true;
          }
        } catch (_) {}
        return false;
      };
      const clean = (s) => String(s || '').replace(/\[\[hatch_widget:[^\]]+\]\]/gi, '').replace(/\s+/g, ' ').trim();

      // 1) Collect ALL visible iframes (including inside Shadow DOMs!) & broadcast capture trigger
      const findAllIframes = (rootNode) => {
        const found = [];
        const walk = (node) => {
          if (!node || !node.querySelectorAll) return;
          for (const f of node.querySelectorAll('iframe')) found.push(f);
          for (const el of node.querySelectorAll('*')) {
            if (el.shadowRoot) walk(el.shadowRoot);
          }
        };
        walk(rootNode);
        return found;
      };

      let iframeCount = 0;
      let sameOriginIframe = null;
      let primaryIframeRect = null;
      let srcdocHtml = '';
      const visibleIframes = findAllIframes(document).filter((el) => isVis(el, 160, 120));
      for (let i = 0; i < visibleIframes.length; i++) {
        const f = visibleIframes[i];
        f.setAttribute('data-muse-frame-slot', String(i));
        iframeCount++;
        const fr = f.getBoundingClientRect();
        if (!primaryIframeRect || (fr.width * fr.height > primaryIframeRect.w * primaryIframeRect.h)) {
          primaryIframeRect = {
            x: Math.max(0, Math.round(fr.left)),
            y: Math.max(0, Math.round(fr.top)),
            w: Math.max(120, Math.round(Math.min(winW - Math.max(0, fr.left), fr.width))),
            h: Math.max(120, Math.round(Math.min(winH - Math.max(0, fr.top), fr.height))),
          };
          const sd = (f.getAttribute('srcdoc') || '').trim();
          if (sd.length >= 120) srcdocHtml = sd.slice(0, 220000);
        }
        try { f.contentWindow && f.contentWindow.postMessage({ type: '__muse_space_capture__' }, '*'); } catch (_) {}
        try {
          if (f.contentDocument && f.contentDocument.body && (f.contentDocument.body.innerText || '').trim().length > 10) {
            sameOriginIframe = f;
          }
        } catch (_) {}
      }

      // 2) Detect left icon rail / sidebar width accurately (even plain <div> icon rails!)
      let leftRailRight = 0;
      for (const el of document.querySelectorAll('aside, nav, [role="navigation"], body > div, #__next > div, div')) {
        if (!isVis(el, 36, Math.round(winH * 0.55))) continue;
        const r = el.getBoundingClientRect();
        if (r.left <= 12 && r.right >= 40 && r.right <= Math.min(300, winW * 0.34) && r.height >= winH * 0.58) {
          const btnCount = el.querySelectorAll('a, button, [role="button"], svg').length;
          if (btnCount >= 3) {
            leftRailRight = Math.max(leftRailRight, Math.round(r.right));
          }
        }
      }

      const collectLinksFromDoc = (doc, baseHref) => {
        const out = [];
        const seen = new Set();
        for (const lk of doc.querySelectorAll('link[rel~="stylesheet"][href]')) {
          try {
            const u = new URL(lk.getAttribute('href') || '', baseHref);
            if ((u.protocol === 'https:' || u.protocol === 'http:') && !seen.has(u.href)) {
              seen.add(u.href);
              out.push(u.href);
              if (out.length >= 16) break;
            }
          } catch (_) {}
        }
        return out;
      };

      const collectCssFromDoc = (doc) => {
        const chunks = [];
        let total = 0;
        const MAX_CSS = 150000;
        const appendCss = (raw) => {
          if (!raw || total >= MAX_CSS) return;
          const cleaned = raw.replace(/@font-face\s*\{[^}]*data:[^}]*\}/gi, '');
          if (!cleaned) return;
          if (total + cleaned.length > MAX_CSS) {
            chunks.push(cleaned.slice(0, MAX_CSS - total));
            total = MAX_CSS;
          } else {
            chunks.push(cleaned);
            total += cleaned.length;
          }
        };
        for (const st of doc.querySelectorAll('style')) {
          appendCss((st.textContent || '').trim());
          if (total >= MAX_CSS) break;
        }
        if (total < MAX_CSS) {
          try {
            for (const sheet of Array.from(doc.styleSheets || [])) {
              if (sheet.ownerNode && sheet.ownerNode.tagName === 'STYLE') continue;
              try {
                const rules = Array.from(sheet.cssRules || []).map((r) => r.cssText).join('\n');
                appendCss(rules);
                if (total >= MAX_CSS) break;
              } catch (_) {}
            }
          } catch (_) {}
        }
        return chunks.join('\n');
      };

      // Check if we already received a fresh child iframe payload via postMessage
      const pmChild = window.__museLatestChildSpace && (Date.now() - (window.__museLatestChildSpace.ts || 0) < 15000)
        ? window.__museLatestChildSpace
        : null;

      let sourceDoc = document;
      let sourceBaseUrl = location.href;
      let targetRoot = null;
      let sourceKind = 'main';
      if (sameOriginIframe && sameOriginIframe.contentDocument && sameOriginIframe.contentDocument.body) {
        sourceDoc = sameOriginIframe.contentDocument;
        sourceBaseUrl = sameOriginIframe.src || location.href;
        targetRoot = sourceDoc.body;
        sourceKind = 'same_origin_iframe';
      } else {
        // Prefer an open large Space dialog/sheet over <main> (which may still hold the main chat!)
        const openSpaceDialog = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]'))
          .filter((d) => isVis(d, Math.round(winW * 0.42), Math.round(winH * 0.45)))
          .sort((a, b) => (b.getBoundingClientRect().width * b.getBoundingClientRect().height) - (a.getBoundingClientRect().width * a.getBoundingClientRect().height))[0];
        if (openSpaceDialog) {
          targetRoot = openSpaceDialog;
          sourceKind = 'dialog';
        } else {
          const mainEl = document.querySelector('main, [role="main"]');
          if (mainEl && isVis(mainEl, 240, 200) && mainEl.getBoundingClientRect().left >= Math.max(0, leftRailRight - 12)) {
            targetRoot = mainEl;
          } else {
            const cands = Array.from(document.querySelectorAll('main, [role="main"], section, div'))
              .filter((el) => {
                if (!isVis(el, 260, Math.round(winH * 0.45))) return false;
                const r = el.getBoundingClientRect();
                return r.left >= Math.max(36, leftRailRight - 10) && r.width >= winW * 0.42 && r.height >= winH * 0.45;
              })
              .sort((a, b) => {
                const ra = a.getBoundingClientRect();
                const rb = b.getBoundingClientRect();
                return (rb.width * rb.height) - (ra.width * ra.height);
              });
            targetRoot = cands[0] || mainEl || document.body;
          }
        }
      }

      // Compute clean cropRect strictly excluding the left icon rail
      let cropRect = {
        x: leftRailRight > 0 && winW - leftRailRight >= 280 ? leftRailRight : 0,
        y: 0,
        w: leftRailRight > 0 && winW - leftRailRight >= 280 ? Math.round(winW - leftRailRight) : Math.round(winW),
        h: Math.round(winH),
      };
      if (primaryIframeRect && primaryIframeRect.w >= winW * 0.35 && primaryIframeRect.h >= winH * 0.35) {
        cropRect = primaryIframeRect;
      } else if (targetRoot && targetRoot !== document.body) {
        const tr = targetRoot.getBoundingClientRect();
        const tx = Math.max(leftRailRight, Math.round(tr.left));
        if (tr.width >= 260 && tr.height >= 200 && winW - tx >= 240) {
          cropRect = {
            x: tx,
            y: Math.max(0, Math.round(tr.top)),
            w: Math.round(Math.min(winW - tx, tr.width)),
            h: Math.round(Math.min(winH - Math.max(0, tr.top), tr.height)),
          };
        }
      }

      let html = '';
      let css = '';
      let links = [];
      let textLen = 0;
      let visibleTextLen = 0;
      let hasVisual = false;
      let summaryText = '';
      let bodyBg = '';
      let bodyColor = '';
      let htmlClass = '';
      let htmlTheme = '';
      let htmlStyle = '';

      if (targetRoot) {
        const hiddenMarked = [];
        const railMarked = [];
        const canvasSnapshots = new Map();
        let idx = 0;
        let cvIdx = 0;

        for (const el of targetRoot.querySelectorAll('*')) {
          if (isHiddenNode(el)) {
            el.setAttribute('data-muse-strip-hidden', '1');
            hiddenMarked.push(el);
            continue;
          }
          if (sourceKind === 'main' && leftRailRight > 0) {
            const er = el.getBoundingClientRect();
            if (er.width > 0 && er.right <= leftRailRight + 6) {
              el.setAttribute('data-muse-strip-rail', '1');
              railMarked.push(el);
              continue;
            }
          }
          if (el.tagName === 'CANVAS') {
            const r = el.getBoundingClientRect();
            if (r.width >= 32 && r.height >= 24 && cvIdx < 8) {
              try {
                const dataUrl = el.toDataURL('image/png');
                if (dataUrl && dataUrl.length < 180000) {
                  const cid = 'mcv_' + (cvIdx++);
                  el.setAttribute('data-muse-cv-id', cid);
                  canvasSnapshots.set(cid, dataUrl);
                }
              } catch (_) {}
            }
          }
          if (el.matches('a, button, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], input[type="checkbox"], input[type="radio"], summary, [tabindex="0"]')) {
            el.setAttribute('data-muse-act-id', 'mf_' + (idx++));
          }
        }

        const clone = targetRoot.cloneNode(true);
        for (const el of hiddenMarked) el.removeAttribute('data-muse-strip-hidden');
        for (const el of railMarked) el.removeAttribute('data-muse-strip-rail');
        for (const el of targetRoot.querySelectorAll('[data-muse-cv-id]')) el.removeAttribute('data-muse-cv-id');

        for (const bad of clone.querySelectorAll('[data-muse-strip-hidden="1"], [data-muse-strip-rail="1"], script, noscript, template, iframe, object, embed')) {
          bad.remove();
        }
        if (targetRoot === document.body) {
          for (const nav of clone.querySelectorAll('aside, nav, [role="navigation"]')) nav.remove();
        }
        for (const cv of clone.querySelectorAll('canvas[data-muse-cv-id]')) {
          const url = canvasSnapshots.get(cv.getAttribute('data-muse-cv-id') || '');
          if (url) {
            const img = sourceDoc.createElement('img');
            img.src = url;
            img.style.maxWidth = '100%';
            img.style.height = 'auto';
            img.style.display = 'block';
            cv.replaceWith(img);
          }
        }
        // Strip raw [[hatch_widget:...]] placeholder text tokens if present
        try {
          const tw = sourceDoc.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
          let tn;
          while ((tn = tw.nextNode())) {
            if (tn.nodeValue && tn.nodeValue.includes('[[hatch_widget:')) {
              tn.nodeValue = tn.nodeValue.replace(/\[\[hatch_widget:[^\]]+\]\]/gi, '').trim();
            }
          }
        } catch (_) {}

        for (const el of clone.querySelectorAll('*')) {
          for (const attr of Array.from(el.attributes || [])) {
            if (/^on/i.test(attr.name) || attr.name === 'data-muse-strip-hidden' || attr.name === 'data-muse-strip-rail' || attr.name === 'data-muse-cv-id') {
              el.removeAttribute(attr.name);
            }
          }
        }

        const visText = (clone.textContent || '').replace(/\s+/g, ' ').trim();
        textLen = visText.length;
        visibleTextLen = visText.length;
        hasVisual = Boolean(clone.querySelector('svg, img, table, article, section, [role="grid"], [role="list"], h1, h2, h3'));
        summaryText = (clone.textContent || '')
          .split(/\r?\n/)
          .map(clean)
          .filter((l) => l.length >= 2)
          .slice(0, 32)
          .join('\n')
          .slice(0, 1800);
        if (clone.innerHTML.length > 180000) {
          while (clone.children.length > 1 && clone.innerHTML.length > 175000) {
            clone.removeChild(clone.lastElementChild);
          }
        }
        html = (clone.innerHTML || '').trim();
        css = collectCssFromDoc(sourceDoc);
        links = collectLinksFromDoc(sourceDoc, sourceBaseUrl);
        const docHtml = sourceDoc.documentElement;
        htmlClass = (docHtml && typeof docHtml.className === 'string') ? docHtml.className : '';
        htmlTheme = (docHtml && (docHtml.getAttribute('data-theme') || docHtml.getAttribute('data-color-scheme'))) || '';
        htmlStyle = (docHtml && docHtml.getAttribute('style')) || '';
        try {
          bodyBg = getComputedStyle(targetRoot).backgroundColor || getComputedStyle(sourceDoc.body).backgroundColor || '';
          bodyColor = getComputedStyle(targetRoot).color || getComputedStyle(sourceDoc.body).color || '';
        } catch (_) {}
      }

      // If main frame had a cross-origin iframe and postMessage already captured it with richer content, return it!
      if (sourceKind === 'main' && pmChild && (pmChild.visibleTextLen >= 6 || (pmChild.html && pmChild.html.length >= 160))) {
        return JSON.stringify({
          ok: true,
          sourceKind: 'child_iframe',
          iframeCount,
          leftRailRight,
          cropRect,
          textLen: pmChild.visibleTextLen || 0,
          visibleTextLen: pmChild.visibleTextLen || 0,
          hasVisual: Boolean(pmChild.hasVisual),
          html: pmChild.html || '',
          css: pmChild.css || '',
          links: pmChild.links || [],
          baseUrl: pmChild.baseUrl || pmChild.url || location.href,
          htmlClass: pmChild.htmlClass || '',
          htmlTheme: pmChild.htmlTheme || '',
          htmlStyle: pmChild.htmlStyle || '',
          bodyBg: pmChild.bodyBg || '',
          bodyColor: pmChild.bodyColor || '',
          summaryText: pmChild.summaryText || summaryText,
          url: location.href,
        });
      }

      const isChatLike = sourceKind === 'main' && Boolean(
        targetRoot &&
        (
          /^\s*(?:助手消息：|用户消息：)/.test((targetRoot.textContent || '').trim()) ||
          (targetRoot.querySelector('textarea, [contenteditable="true"]') && iframeCount > 0)
        )
      );

      return JSON.stringify({
        ok: true,
        sourceKind,
        iframeCount,
        srcdocHtml,
        isChatLike,
        leftRailRight,
        cropRect,
        textLen,
        visibleTextLen,
        hasVisual,
        html,
        css,
        links,
        baseUrl: sourceBaseUrl,
        htmlClass,
        htmlTheme,
        htmlStyle,
        bodyBg,
        bodyColor,
        summaryText,
        url: location.href,
      });
    } catch (err) {
      return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
    }
  })();
  """#

  static func buildRelayClickActJs(actId: String, label: String) -> String {
    let idJson = jsonString(actId)
    let lblJson = jsonString(label)
    return """
    (() => {
      try {
        const actId = \(idJson).trim();
        const label = \(lblJson).trim().toLowerCase();
        if (actId.startsWith('cf_')) {
          let sent = 0;
          for (const f of document.querySelectorAll('iframe')) {
            try {
              if (f.contentWindow) {
                f.contentWindow.postMessage({ type: '__muse_space_act__', actId, label }, '*');
                sent++;
              }
            } catch (_) {}
          }
          return JSON.stringify({ ok: sent > 0, method: 'child_iframe_act', sent });
        }
        const tryDoc = (doc) => {
          if (!doc) return false;
          let hit = actId ? doc.querySelector('[data-muse-act-id="' + actId.replace(/"/g, '') + '"]') : null;
          if (!hit && label) {
            const els = Array.from(doc.querySelectorAll('a, button, [role="button"], [role="tab"], [role="switch"], label'));
            hit = els.find((el) => String(el.innerText || el.getAttribute('aria-label') || '').trim().toLowerCase() === label)
              || els.find((el) => String(el.innerText || el.getAttribute('aria-label') || '').trim().toLowerCase().includes(label));
          }
          if (!hit) return false;
          const toggle = hit.matches('input[type="checkbox"], [role="switch"]') ? hit : hit.querySelector('input[type="checkbox"], [role="switch"]');
          if (toggle) toggle.click();
          else hit.click();
          return true;
        };
        if (tryDoc(document)) return JSON.stringify({ ok: true, method: 'main_act' });
        for (const f of document.querySelectorAll('iframe')) {
          try { if (tryDoc(f.contentDocument)) return JSON.stringify({ ok: true, method: 'same_origin_iframe_act' }); } catch (_) {}
        }
        return JSON.stringify({ ok: false, error: '未找到对应交互元素' });
      } catch (err) {
        return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
      }
    })();
    """
  }

  /// Injected into ALL child iframes of MobileMirrorView (`forMainFrameOnly: false`) so taps & scrolls
  /// forwarded via postMessage work inside cross-origin / sandboxed Muse Space mini-apps reliably!
  static let mobileMirrorChildFrameJs: String = #"""
  (() => {
    try {
      if (window.self === window.top) return;
      if (window.__museMirrorChildInstalled) return;
      window.__museMirrorChildInstalled = true;

      const deepPoint = (px, py) => {
        let el = document.elementFromPoint(px, py);
        let guard = 0;
        while (el && el.shadowRoot && guard++ < 8) {
          const inner = el.shadowRoot.elementFromPoint(px, py);
          if (!inner || inner === el) break;
          el = inner;
        }
        return el;
      };

      const scrollNearest = (startEl, dy) => {
        let cur = startEl;
        while (cur && cur !== document.documentElement) {
          try {
            const st = getComputedStyle(cur);
            if (/(auto|scroll|overlay)/.test(st.overflowY || '') && cur.scrollHeight > cur.clientHeight + 12) {
              const before = cur.scrollTop;
              cur.scrollBy({ top: dy, behavior: 'instant' });
              if (Math.abs(cur.scrollTop - before) > 2) return true;
            }
          } catch (_) {}
          cur = cur.parentElement;
        }
        const se = document.scrollingElement || document.documentElement;
        if (se && se.scrollHeight > se.clientHeight + 8) {
          const before = se.scrollTop;
          window.scrollBy(0, dy);
          if (Math.abs(se.scrollTop - before) > 2) return true;
        }
        // Fallback: tallest scrollable container in child iframe
        const scrollers = Array.from(document.querySelectorAll('main, section, div'))
          .filter((el) => {
            const r = el.getBoundingClientRect();
            if (r.width < 160 || r.height < 140) return false;
            try {
              const st = getComputedStyle(el);
              return /(auto|scroll|overlay)/.test(st.overflowY || '') && el.scrollHeight > el.clientHeight + 20;
            } catch (_) { return false; }
          })
          .sort((a, b) => (b.scrollHeight - b.clientHeight) - (a.scrollHeight - a.clientHeight));
        if (scrollers[0]) {
          scrollers[0].scrollBy({ top: dy, behavior: 'instant' });
          return true;
        }
        return false;
      };

      window.addEventListener('message', (ev) => {
        try {
          const d = ev && ev.data;
          if (!d || typeof d !== 'object') return;
          if (d.type === '__muse_mirror_tap__') {
            const x = Number(d.x || 0);
            const y = Number(d.y || 0);
            const hit = deepPoint(x, y);
            if (!hit) return;
            if (hit.tagName === 'IFRAME' && hit.contentWindow) {
              const ir = hit.getBoundingClientRect();
              hit.contentWindow.postMessage({ type: '__muse_mirror_tap__', x: x - ir.left, y: y - ir.top }, '*');
              return;
            }
            const target = hit.closest('a, button, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], input, textarea, select, label, [tabindex]') || hit;
            const opts = { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y };
            try { target.dispatchEvent(new PointerEvent('pointerdown', opts)); } catch (_) {}
            try { target.dispatchEvent(new MouseEvent('mousedown', opts)); } catch (_) {}
            try { target.dispatchEvent(new PointerEvent('pointerup', opts)); } catch (_) {}
            try { target.dispatchEvent(new MouseEvent('mouseup', opts)); } catch (_) {}
            if (typeof target.focus === 'function') { try { target.focus(); } catch (_) {} }
            if (typeof target.click === 'function') target.click();
          } else if (d.type === '__muse_mirror_scroll__') {
            const x = Number(d.x || 0);
            const y = Number(d.y || 0);
            const dy = Number(d.deltaY || 320);
            const hit = deepPoint(x, y) || document.body;
            if (hit && hit.tagName === 'IFRAME' && hit.contentWindow) {
              const ir = hit.getBoundingClientRect();
              hit.contentWindow.postMessage({ type: '__muse_mirror_scroll__', x: x - ir.left, y: y - ir.top, deltaY: dy }, '*');
              return;
            }
            scrollNearest(hit, dy);
          }
        } catch (_) {}
      });
    } catch (_) {}
  })();
  """#

  /// Clicks the 2nd bottom-navigation tab (Spaces / 空间) in muse.ai's 390px mobile web UI.
  static let mobileWebOpenSpacesTabJs: String = #"""
  (() => {
    try {
      const winH = window.innerHeight || 760;
      const winW = window.innerWidth || 390;
      if (/^\/spaces\b/i.test(location.pathname)) {
        return JSON.stringify({ ok: true, alreadyOnSpaces: true });
      }
      const isVis = (el) => {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        return r.width >= 18 && r.height >= 18;
      };
      // 1) Direct link/button with /spaces href or aria-label containing 空间 / Spaces
      const direct = Array.from(document.querySelectorAll('a, button, [role="tab"], [role="button"]')).find((el) => {
        if (!isVis(el)) return false;
        const href = (el.getAttribute('href') || '').toLowerCase();
        const lbl = ((el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText || '') + '').trim();
        return href === '/spaces' || href.startsWith('/spaces?') || /^(?:空间|Spaces)$/i.test(lbl);
      });
      if (direct) {
        direct.click();
        return JSON.stringify({ ok: true, method: 'direct' });
      }
      // 2) Bottom 6-icon nav bar on muse.ai mobile web: 2nd button from left (x ~ 16%..34%, y > winH - 96)
      const bottomBtns = Array.from(document.querySelectorAll('a, button, [role="tab"], [role="button"]'))
        .filter((el) => {
          if (!isVis(el)) return false;
          const r = el.getBoundingClientRect();
          return r.top >= winH - 96 && r.bottom <= winH + 6 && r.width <= 96 && r.height <= 76 && r.left >= 0 && r.right <= winW + 4;
        })
        .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      if (bottomBtns.length >= 4) {
        bottomBtns[1].click();
        return JSON.stringify({ ok: true, method: 'bottom_nav_index_1', count: bottomBtns.length });
      }
      return JSON.stringify({ ok: false, count: bottomBtns.length });
    } catch (err) {
      return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
    }
  })();
  """#

  /// Read-only scan for scheduled / recurring tasks from passive network/WS cache, React Fiber state, visible DOM (including StyleX panels), and __next_f payload.
  static let scanScheduledTasksJs: String = makeScanScheduledTasksJs(skipRefresh: false)
  static let scanScheduledTasksRetryJs: String = makeScanScheduledTasksJs(skipRefresh: true)

  private static func makeScanScheduledTasksJs(skipRefresh: Bool) -> String {
    let skipFlag = skipRefresh ? "true" : "false"
    return """
  (() => {
    try {
      const SKIP_REFRESH = \(skipFlag);
      const CACHE_TTL_MS = 10 * 60 * 1000;
      const clean = (s) => String(s || '').replace(/\\s+/g, ' ').trim();
      const tasks = [];
      const seen = new Set();
      const STRONG_SCHED_RE = /(?:每天|每日|每周|每月|每小时|每隔|工作日|定时任务|预定任务|计划任务|每日同步|心跳|下次执行|即将执行|cron|daily|weekly|monthly|hourly|every\\s+(?:\\d+\\s*)?(?:min|minute|hour|day|week|month|weekday|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|scheduled\\s+task|recurring|next\\s+run|upcoming\\s+task)/i;
      const PANEL_SCHED_RE = /(?:每天|每日|每周|每月|每小时|每隔|工作日|明天|下周|定时|预定|计划|下次|即将|cron|daily|weekly|monthly|hourly|every\\s+|tomorrow|next\\s+week|scheduled|recurring|upcoming|at\\s+\\d{1,2}:\\d{2}|\\d{1,2}:\\d{2}\\s*(?:AM|PM)?)/i;
      const SECTION_HEAD_RE = /(?:定时任务|预定任务|计划任务|即将执行|计划中|scheduled\\s+tasks?|upcoming(?:\\s+tasks?)?|automations?|routines?)/i;
      const STATUS_RE = /(?:已启用|运行中|启用|active|enabled|paused|已暂停|暂停|disabled|已完成|completed|待执行|upcoming|scheduled)/i;
      const UI_CHROME_RE = /^(?:定时任务|预定任务|计划任务|即将执行|全部|刷新|新建|添加|创建|编辑|删除|查看全部|展开|收起|scheduled\\s*tasks?|upcoming|all|new|add|create|edit|delete|refresh|view\\s*all|more)$/i;

      const pushTask = (title, schedule, status, nextRun, source) => {
        const t = clean(title).slice(0, 90);
        if (!t || t.length < 2 || UI_CHROME_RE.test(t)) return;
        const key = t.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        tasks.push({
          title: t,
          schedule: clean(schedule).slice(0, 64) || '定时执行',
          status: clean(status).slice(0, 24) || '已启用',
          nextRun: clean(nextRun).slice(0, 40) || '',
          source: clean(source) || 'dom',
        });
      };

      // 0) Only trigger Server Action refresh when actions exist or scripts haven't been scanned yet (avoids 650ms stall on empty accounts)
      let hasRefreshableActions = false;
      try {
        const knownActions = Array.isArray(window.__museScheduledActions) ? window.__museScheduledActions : [];
        const canRefresh = !SKIP_REFRESH && typeof window.__museRefreshScheduledTasks === 'function' && (knownActions.length > 0 || !window.__museSchedScriptsScanned);
        if (canRefresh) {
          window.__museRefreshScheduledTasks(true);
          hasRefreshableActions = true;
        }
      } catch (_) {}

      // 1) Highest-signal: structured tasks captured from WebSocket / fetch / Server Actions / TTL-bounded localStorage cache
      try {
        let cached = Array.isArray(window.__museScheduledTasks) ? window.__museScheduledTasks : [];
        if (cached.length === 0) {
          const raw = localStorage.getItem('__muse_cached_scheduled_tasks_v1__');
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.tasks) && (!parsed.updatedAtMs || (Date.now() - parsed.updatedAtMs) < CACHE_TTL_MS)) {
              cached = parsed.tasks;
            }
          }
        }
        for (const item of cached) {
          if (item && item.title) pushTask(item.title, item.schedule, item.status, item.nextRun, item.source || 'cache');
        }
      } catch (_) {}

      // 2) Walk React Fiber tree from true Next.js App Router / Pages Router HostRoot
      if (tasks.length < 20 && typeof window.__museExtractScheduledTasksFromNode === 'function') {
        try {
          const candidates = [document, document.documentElement, document.body, document.getElementById('__next')];
          if (document.body) {
            for (const ch of Array.from(document.body.children).slice(0, 6)) candidates.push(ch);
          }
          let startFiber = null;
          for (const node of candidates) {
            if (!node) continue;
            let fKey = null;
            try { fKey = Object.keys(node).find((k) => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$')); } catch (_) {}
            if (fKey) {
              let f = node[fKey];
              if (f && f.stateNode && f.stateNode.current) f = f.stateNode.current;
              let climb = 0;
              while (f && f.return && climb < 40) { f = f.return; climb++; }
              if (f && typeof f === 'object') { startFiber = f; break; }
            }
          }
          if (startFiber) {
            const queue = [startFiber];
            let visited = 0;
            const fiberFound = [];
            const fiberSeen = new Set();
            while (queue.length > 0 && visited < 1800 && fiberFound.length < 25) {
              const f = queue.shift();
              if (!f || typeof f !== 'object') continue;
              visited++;
              try {
                if (f.memoizedProps && typeof f.memoizedProps === 'object') {
                  window.__museExtractScheduledTasksFromNode(f.memoizedProps, fiberFound, fiberSeen, 'react');
                }
                let st = f.memoizedState;
                let stSteps = 0;
                while (st && typeof st === 'object' && stSteps < 16 && fiberFound.length < 25) {
                  if (st.memoizedState && typeof st.memoizedState === 'object') {
                    window.__museExtractScheduledTasksFromNode(st.memoizedState, fiberFound, fiberSeen, 'react');
                  }
                  st = st.next;
                  stSteps++;
                }
              } catch (_) {}
              if (f.child) queue.push(f.child);
              if (f.sibling) queue.push(f.sibling);
            }
            if (fiberFound.length > 0) {
              for (const item of fiberFound) pushTask(item.title, item.schedule, item.status, item.nextRun, 'react');
              if (typeof window.__museMergeScheduledTasks === 'function') window.__museMergeScheduledTasks(fiberFound, 'react', true);
            }
          }
        } catch (_) {}
      }

      // 3) Visible DOM scan — supports StyleX atomic class names via heading/aria-label sections, with strict chat exclusion & bounded traversal
      const isInChatBubble = (el) => Boolean(el.closest && el.closest('pre, code, [data-message-author-role], [data-role], [data-testid*="message" i], [data-testid*="turn" i], [data-testid*="assistant" i], [data-testid*="response" i], [class*="markdown" i], [class*="prose" i], [contenteditable="true"], textarea'));
      const scanBox = (box, loosePattern) => {
        if (!box || tasks.length >= 25) return;
        const rows = box.querySelectorAll('li, [role="listitem"], [role="button"], article, button, a, div');
        const limit = Math.min(rows.length, 260);
        for (let i = 0; i < limit; i++) {
          if (tasks.length >= 25) break;
          const row = rows[i];
          if (isInChatBubble(row)) continue;
          const r = row.getBoundingClientRect();
          if (r.width < 110 || r.height < 24 || r.height > 190) continue;
          if (row.querySelectorAll('li, [role="listitem"]').length > 2) continue;
          const lines = (row.innerText || '').split(/\\r?\\n/).map(clean).filter(Boolean);
          if (lines.length === 0 || lines.length > 6) continue;
          const joined = lines.join(' ');
          if (joined.length > 260) continue;
          const re = loosePattern ? PANEL_SCHED_RE : STRONG_SCHED_RE;
          if (!re.test(joined)) continue;
          const schedLine = lines.find((l) => re.test(l) && l !== lines[0]) || (joined.match(re)?.[0] || '');
          const statusLine = lines.find((l) => STATUS_RE.test(l)) || '';
          const titleLine = lines.find((l) => !UI_CHROME_RE.test(l) && l !== statusLine) || lines[0];
          pushTask(titleLine, schedLine, statusLine, '', 'dom');
        }
      };

      const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, [role="heading"], [aria-label]'));
      const seenBoxes = new Set();
      for (const h of headings) {
        const label = clean((h.getAttribute && h.getAttribute('aria-label')) || h.textContent || '');
        if (!label || label.length > 60 || !SECTION_HEAD_RE.test(label)) continue;
        let box = h.closest('section, aside, [role="dialog"], [role="complementary"], [role="region"], [role="tabpanel"]') || h.parentElement?.parentElement || h.parentElement;
        if (box && !seenBoxes.has(box)) {
          seenBoxes.add(box);
          scanBox(box, true);
        }
      }

      if (tasks.length < 20) {
        const isTaskRoute = /\\/(?:tasks|scheduled|schedules|upcoming|goals|automations|routines)/i.test(location.pathname || '');
        const sel = isTaskRoute
          ? '[data-testid*="schedule" i], [data-testid*="upcoming" i], [data-testid*="task" i], [class*="schedule" i], [class*="reminder" i], [class*="cron" i], aside, main, [role="complementary"], [role="dialog"], [role="region"], [role="tabpanel"]'
          : '[data-testid*="schedule" i], [data-testid*="upcoming" i], [data-testid*="task" i], [class*="schedule" i], [class*="reminder" i], [class*="cron" i], aside, [role="complementary"], [role="dialog"], [role="tabpanel"]';
        const containers = Array.from(document.querySelectorAll(sel));
        for (const box of containers) {
          if (seenBoxes.has(box)) continue;
          seenBoxes.add(box);
          scanBox(box, false);
          if (tasks.length >= 20) break;
        }
      }

      // 4) Fallback: check Next.js hydration chunks (__next_f) for structured scheduled task objects
      if (tasks.length < 20 && Array.isArray(self.__next_f)) {
        const objRe = /\\{[^{}]{10,500}"(?:cron|cron_expression|cronExpression|rrule|schedule_description|scheduleDescription|schedule_text|scheduleText|recurrence|recurrence_rule|recurrenceRule|scheduled_at|scheduledAt|next_run_at|nextRunAt)"\\s*:\\s*"([^"]+)"[^{}]{0,400}\\}/g;
        for (let i = 0; i < self.__next_f.length && tasks.length < 25; i++) {
          const entry = self.__next_f[i];
          const s = Array.isArray(entry) && typeof entry[1] === 'string' ? entry[1] : '';
          if (!s || s.length > 260000 || !/(?:schedule_description|scheduleDescription|schedule_text|scheduleText|cron|rrule|recurrence|scheduled_at|next_run_at|nextRunAt)/i.test(s)) continue;
          let m;
          while ((m = objRe.exec(s)) !== null && tasks.length < 25) {
            const raw = m[0];
            const titleM = raw.match(/"(?:title|name|label|summary|prompt|description)"\\s*:\\s*"([^"]{2,90})"/);
            const stM = raw.match(/"(?:status|state)"\\s*:\\s*"([^"]{2,24})"/);
            if (titleM) pushTask(titleM[1], m[1], stM ? stM[1] : '已启用', '', 'next_f');
          }
        }
      }

      return JSON.stringify({ ok: true, tasks, hasRefreshableActions });
    } catch (err) {
      return JSON.stringify({ ok: false, tasks: [], hasRefreshableActions: false, error: String(err && (err.message || err)) });
    }
  })();
  """
  }

  static func buildUploadLocalFileJs(
    fileName: String,
    mimeType: String,
    base64Data: String,
    prompt: String,
    autoSubmit: Bool
  ) -> String {
    let payload: [String: Any] = [
      "fileName": fileName,
      "mimeType": mimeType,
      "base64Data": base64Data,
      "prompt": prompt,
      "autoSubmit": autoSubmit
    ]
    let jsonStr = String(data: (try? JSONSerialization.data(withJSONObject: payload)) ?? Data("{}".utf8), encoding: .utf8) ?? "{}"
    return #"""
    (() => {
      try {
        const cfg = __PAYLOAD__;
        const bin = atob(cfg.base64Data || '');
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], cfg.fileName || 'upload.bin', { type: cfg.mimeType || 'application/octet-stream' });
        const dt = new DataTransfer();
        dt.items.add(file);

        const findComposer = () => {
          const cands = Array.from(document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]'))
            .filter((el) => {
              try {
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden') return false;
                if (el.closest('header, nav')) return false;
                return true;
              } catch (_) { return false; }
            });
          return cands[cands.length - 1] || null;
        };

        const ATTACH_REJECT_RE = /(?:too\s+large\s+to\s+attach|file\s+(?:is\s+)?too\s+large|exceeds?\s+(?:the\s+)?(?:size\s+)?limit|附件过大|图片过大|文件过大|超出.*大小限制|檔案過大|圖片過大|파일이\s*너무\s*큽니다)/i;
        const collectVisibleRejects = () => {
          const out = [];
          const nodes = document.querySelectorAll('[role="alert"], [role="status"], [class*="toast" i], [class*="error" i]');
          for (const n of nodes) {
            if (!n || !n.isConnected || n.getAttribute('aria-hidden') === 'true') continue;
            const r = n.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) continue;
            try {
              const st = getComputedStyle(n);
              if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) <= 0.05) continue;
            } catch (_) {}
            const txt = (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim();
            if (txt && txt.length <= 240 && ATTACH_REJECT_RE.test(txt)) out.push(txt);
          }
          return out;
        };
        const preExistingRejects = new Set(collectVisibleRejects());
        const findNewAttachmentRejection = () => {
          for (const txt of collectVisibleRejects()) {
            if (!preExistingRejects.has(txt)) return txt;
          }
          return '';
        };
        const composer = findComposer();
        const formScope = composer ? (composer.closest('form') || composer.parentElement?.parentElement || document) : document;
        const fileInput = formScope.querySelector('input[type="file"]') || document.querySelector('input[type="file"]');
        let attachedVia = 'none';
        if (fileInput) {
          try {
            fileInput.files = dt.files;
            fileInput.dispatchEvent(new Event('input', { bubbles: true }));
            fileInput.dispatchEvent(new Event('change', { bubbles: true }));
            attachedVia = 'file_input';
          } catch (_) {}
        }
        if (attachedVia === 'none') {
          const dropTarget = composer || document.querySelector('main') || document.body;
          if (dropTarget) {
            try {
              const ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
              dropTarget.dispatchEvent(ev);
              attachedVia = 'drop';
            } catch (_) {}
          }
        }
        if (attachedVia === 'none') {
          return JSON.stringify({ ok: false, error: '未在 Muse 页面找到可上传文件的输入框' });
        }

        let promptInjected = false;
        const promptText = String(cfg.prompt || '').trim();
        if (promptText && composer) {
          try {
            composer.focus({ preventScroll: true });
            if (composer.tagName === 'TEXTAREA' || composer.tagName === 'INPUT') {
              const proto = composer.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
              const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
              if (setter) setter.call(composer, promptText);
              else composer.value = promptText;
              composer.dispatchEvent(new Event('input', { bubbles: true }));
            } else {
              composer.textContent = promptText;
              composer.dispatchEvent(new InputEvent('input', { bubbles: true, data: promptText, inputType: 'insertText' }));
            }
            promptInjected = true;
          } catch (_) {}
        }

        let submitScheduled = false;
        const immediateReject = findNewAttachmentRejection();
        if (immediateReject) {
          return JSON.stringify({ ok: false, error: '附件被 Muse 拒收：' + immediateReject, attachmentRejected: true });
        }
        if (cfg.autoSubmit === true) {
          submitScheduled = true;
          setTimeout(() => {
            try {
              if (findNewAttachmentRejection()) return;
              const comp = findComposer();
              const scope = comp ? (comp.closest('form') || comp.parentElement?.parentElement || document) : document;
              const btns = Array.from(scope.querySelectorAll('button, [role="button"]')).filter((b) => {
                if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
                const lbl = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.textContent || '')).toLowerCase();
                if (/stop|停止|attach|upload|voice|mic|上传|附件|语音/.test(lbl)) return false;
                return b.type === 'submit' || /send|submit|发送|提交/.test(lbl);
              });
              const target = btns[btns.length - 1];
              if (target) {
                target.click();
              } else if (comp) {
                comp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
              }
            } catch (_) {}
          }, 700);
        }

        return JSON.stringify({
          ok: true,
          fileName: file.name,
          mimeType: file.type,
          bytes: bytes.length,
          attachedVia,
          promptInjected,
          submitScheduled
        });
      } catch (err) {
        return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
      }
    })();
    """#.replacingOccurrences(of: "__PAYLOAD__", with: jsonStr)
  }

  /// Two-phase synchronous DOM helper for MCP `muse_download_media` to trigger Muse's
  /// native "更多选项 / More options -> 保存 / Save / 下载 / Download" action on the latest
  /// assistant turn's media cards so full-resolution original images (.webp/.png) and
  /// original videos (.mp4) are downloaded instead of chat-list thumbnails.
  static func buildMcpMediaCardActionJs(cardIndex: Int, phase: String) -> String {
    let payloadObj: [String: Any] = [
      "cardIndex": cardIndex,
      "phase": phase
    ]
    let payloadData = (try? JSONSerialization.data(withJSONObject: payloadObj)) ?? Data("{}".utf8)
    let jsonStr = String(data: payloadData, encoding: .utf8) ?? "{}"
    return #"""
    (() => {
      try {
        const cfg = __PAYLOAD__;
        const isVis = (el, minW = 8, minH = 8) => {
          if (!el || !el.isConnected) return false;
          const r = el.getBoundingClientRect();
          if (r.width < minW || r.height < minH) return false;
          try {
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) <= 0.02) return false;
          } catch (_) {}
          return true;
        };
        const realClick = (btn) => {
          try { btn.focus?.({ preventScroll: true }); } catch (_) {}
          try {
            const r = btn.getBoundingClientRect?.();
            const cx = r && r.width > 0 ? Math.round(r.left + r.width / 2) : 1;
            const cy = r && r.height > 0 ? Math.round(r.top + r.height / 2) : 1;
            const base = { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy, button: 0 };
            if (typeof PointerEvent === 'function') {
              btn.dispatchEvent(new PointerEvent('pointerdown', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1 }));
            }
            btn.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 }));
            if (typeof PointerEvent === 'function') {
              btn.dispatchEvent(new PointerEvent('pointerup', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 0 }));
            }
            btn.dispatchEvent(new MouseEvent('mouseup', { ...base, buttons: 0 }));
          } catch (_) {}
          try {
            if (typeof btn.click === 'function') btn.click();
            else btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
          } catch (_) {}
        };
        const btnLabel = (el) => (
          (el.getAttribute('aria-label') || '') + ' ' +
          (el.getAttribute('title') || '') + ' ' +
          (el.getAttribute('data-testid') || '') + ' ' +
          (el.innerText || el.textContent || '')
        ).replace(/\s+/g, ' ').trim();

        const SAVE_ITEM_RE = /^(?:保存|保存原图|保存原圖|保存图片|保存圖片|保存视频|保存影片|下载|下載|下载原图|下載原圖|下载视频|下載影片|저장|원본\s*저장|이미지\s*저장|동영상\s*저장|다운로드|save|save image|save video|save original|download|download original|download image|download video)$/i;
        const SAVE_LOOSE_RE = /(?:保存|下载|下載|저장|다운로드|\bsave\b|\bdownload\b)/i;
        const SAVE_EXCLUDE_RE = /(?:复制|複製|链接|連結|分享|删除|刪除|移除|举报|檢舉|복사|링크|공유|삭제|신고|copy|link|share|delete|remove|report)/i;
        const MORE_BTN_RE = /(?:更多选项|更多選項|更多操作|更多|더보기|옵션|more\s*options?|more\s*actions?|options|menu)/i;

        if (cfg.phase === 'click_menu_save') {
          const isFloatingMenu = (el) => {
            if (!isVis(el, 40, 24)) return false;
            if (el.closest('nav, aside, header, footer')) return false;
            const role = (el.getAttribute('role') || '').toLowerCase();
            if (role === 'menu' || role === 'listbox') return true;
            if (el.hasAttribute('data-radix-popper-content-wrapper') || el.hasAttribute('data-floating-ui-portal')) return true;
            try {
              const st = getComputedStyle(el);
              return st.position === 'fixed' || st.position === 'absolute';
            } catch (_) { return false; }
          };
          const menuContainers = Array.from(document.querySelectorAll(
            '[role="menu"], [role="listbox"], [data-radix-popper-content-wrapper], [data-floating-ui-portal], [class*="popover" i], [class*="dropdown" i]'
          )).filter(isFloatingMenu);
          const menuItems = [];
          for (const box of menuContainers) {
            for (const item of box.querySelectorAll('[role="menuitem"], [role="option"], button, a')) {
              if (isVis(item, 24, 16) && !item.disabled && item.getAttribute('aria-disabled') !== 'true') {
                menuItems.push(item);
              }
            }
          }
          if (menuItems.length === 0) {
            for (const item of document.querySelectorAll('[role="menuitem"]')) {
              if (isVis(item, 24, 16) && !item.disabled && !item.closest('nav, aside, header, footer')) menuItems.push(item);
            }
          }
          let target = menuItems.find((el) => {
            const l = btnLabel(el);
            return l && l.length <= 40 && SAVE_ITEM_RE.test(l) && !SAVE_EXCLUDE_RE.test(l);
          });
          if (!target) {
            target = menuItems.find((el) => {
              const l = btnLabel(el);
              return l && l.length <= 40 && SAVE_LOOSE_RE.test(l) && !SAVE_EXCLUDE_RE.test(l);
            });
          }
          if (target) {
            const pickedLabel = btnLabel(target);
            realClick(target);
            return JSON.stringify({ ok: true, clicked: true, label: pickedLabel });
          }
          try {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
          } catch (_) {}
          return JSON.stringify({ ok: true, clicked: false, menuItemCount: menuItems.length });
        }

        const root = document.querySelector('main, [role="main"]') || document.body;
        const USER_BUBBLE_SEL = '[data-message-author-role="user"], [data-role="user"], [data-testid*="user-message" i], [data-testid*="user_message" i], [class*="user-message" i], [class*="userMessage" i]';
        const UPLOAD_EXCLUDE_SEL = 'nav, aside, header, footer, form, [contenteditable], [class*="composer" i], [class*="attachment" i], [data-testid*="attachment" i], [data-testid*="upload" i]';
        const userNodes = Array.from(root.querySelectorAll(USER_BUBBLE_SEL)).filter((el) => isVis(el, 20, 12));
        const lastUser = userNodes.length ? userNodes[userNodes.length - 1] : null;
        const isAfterLastUser = (el) => {
          if (!lastUser) return true;
          if (lastUser === el || lastUser.contains(el)) return false;
          return Boolean(lastUser.compareDocumentPosition(el) & 4);
        };

        const bestImgSrc = (img) => {
          const srcset = (img.getAttribute('srcset') || '').trim();
          let best = img.currentSrc || img.src || '';
          let bestW = 0;
          if (srcset) {
            for (const part of srcset.split(',')) {
              const segs = part.trim().split(/\s+/);
              if (segs.length >= 2) {
                const w = parseInt(segs[1], 10);
                if (!Number.isNaN(w) && w > bestW && /^https?:\/\//i.test(segs[0])) {
                  bestW = w;
                  best = segs[0];
                }
              }
            }
          }
          return best;
        };

        const rawMedia = Array.from(root.querySelectorAll('video, img')).filter((el) => {
          if (el.closest(UPLOAD_EXCLUDE_SEL)) return false;
          if (el.closest(USER_BUBBLE_SEL)) return false;
          if (!isAfterLastUser(el)) return false;
          if (!isVis(el, 100, 70)) return false;
          if (el.tagName === 'IMG') {
            const nw = el.naturalWidth || 0;
            const nh = el.naturalHeight || 0;
            const r = el.getBoundingClientRect();
            if (Math.max(nw, r.width) < 140 || Math.max(nh, r.height) < 90) return false;
          }
          return true;
        });

        const cards = [];
        const seenCards = new Set();
        for (const m of rawMedia) {
          let card = m.parentElement;
          let bestCard = card || m;
          for (let depth = 0; depth < 5 && card && card !== root && card !== document.body; depth++) {
            const r = card.getBoundingClientRect();
            if (r.width > 0 && r.height > 0 && r.width <= window.innerWidth * 0.92 && r.height <= window.innerHeight * 0.92) {
              const mediaInside = rawMedia.filter((rm) => card.contains(rm));
              if (mediaInside.length > 1) break;
              const btns = card.querySelectorAll('button, [role="button"], a[download]');
              if (btns.length >= 1 && btns.length <= 12) {
                bestCard = card;
                break;
              }
            }
            card = card.parentElement;
          }
          if (seenCards.has(bestCard)) continue;
          seenCards.add(bestCard);
          const videoEl = m.tagName === 'VIDEO' ? m : bestCard.querySelector('video');
          const imgEl = m.tagName === 'IMG' ? m : bestCard.querySelector('img');
          const cardTxt = (bestCard.innerText || '').trim();
          const hasDurationBadge = /\b\d{1,2}:\d{2}\b/.test(cardTxt);
          const hasPlayHint = Boolean(videoEl) || hasDurationBadge || Boolean(bestCard.querySelector('[aria-label*="play" i], [aria-label*="播放"], [data-testid*="video" i]'));
          const videoSrc = videoEl ? (videoEl.currentSrc || videoEl.src || (videoEl.querySelector('source')?.src || '')) : '';
          const imageSrc = imgEl ? bestImgSrc(imgEl) : '';
          cards.push({
            el: bestCard,
            kind: hasPlayHint ? 'video' : 'image',
            videoSrc,
            imageSrc
          });
        }

        const idx = Number(cfg.cardIndex || 0);
        if (idx < 0 || idx >= cards.length) {
          return JSON.stringify({ ok: true, totalCards: cards.length, hasCard: false });
        }
        const targetCard = cards[idx];
        try { targetCard.el.scrollIntoView({ block: 'center', behavior: 'instant' }); } catch (_) {}
        try {
          targetCard.el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
          targetCard.el.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
          if (typeof PointerEvent === 'function') {
            targetCard.el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
          }
        } catch (_) {}

        const cardBtns = Array.from(targetCard.el.querySelectorAll('button, [role="button"], a[download]')).filter((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true');
        const directSave = cardBtns.find((b) => {
          if (b.tagName === 'A' && b.hasAttribute('download')) return true;
          const l = btnLabel(b);
          return l && l.length <= 36 && SAVE_ITEM_RE.test(l) && !SAVE_EXCLUDE_RE.test(l);
        });
        if (directSave) {
          realClick(directSave);
          return JSON.stringify({
            ok: true,
            totalCards: cards.length,
            hasCard: true,
            kind: targetCard.kind,
            directClicked: true,
            menuOpened: false,
            videoSrc: targetCard.videoSrc,
            imageSrc: targetCard.imageSrc
          });
        }

        let moreBtn = cardBtns.find((b) => MORE_BTN_RE.test(btnLabel(b)));
        if (!moreBtn) {
          moreBtn = cardBtns.find((b) => {
            const circles = b.querySelectorAll('svg circle');
            if (circles.length === 3) return true;
            const t = (b.innerText || b.textContent || '').trim();
            return t === '⋯' || t === '…' || t === '...' || t === '⋮';
          });
        }
        if (moreBtn) {
          realClick(moreBtn);
          return JSON.stringify({
            ok: true,
            totalCards: cards.length,
            hasCard: true,
            kind: targetCard.kind,
            directClicked: false,
            menuOpened: true,
            videoSrc: targetCard.videoSrc,
            imageSrc: targetCard.imageSrc
          });
        }

        return JSON.stringify({
          ok: true,
          totalCards: cards.length,
          hasCard: true,
          kind: targetCard.kind,
          directClicked: false,
          menuOpened: false,
          videoSrc: targetCard.videoSrc,
          imageSrc: targetCard.imageSrc
        });
      } catch (err) {
        return JSON.stringify({ ok: false, error: String(err && (err.message || err)) });
      }
    })();
    """#.replacingOccurrences(of: "__PAYLOAD__", with: jsonStr)
  }

  /// Synchronously snapshots up to 2 AI-generated images from the latest assistant turn
  /// (strictly excluding user-uploaded reference images and composer attachments) as JPEG
  /// data URLs so group chat relays (A2A / Commander) can automatically pass generated media
  /// to the next member's turn.
  static let extractLatestAssistantImagesDataUrlsJs: String = #"""
  (() => {
    try {
      const isVis = (el, minW = 80, minH = 60) => {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        if (r.width < minW || r.height < minH) return false;
        try {
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) <= 0.02) return false;
        } catch (_) {}
        return true;
      };
      const root = document.querySelector('main, [role="main"]') || document.body;
      const USER_BUBBLE_SEL = '[data-message-author-role="user"], [data-role="user"], [data-testid*="user-message" i], [data-testid*="user_message" i], [class*="user-message" i], [class*="userMessage" i]';
      const UPLOAD_EXCLUDE_SEL = 'nav, aside, header, footer, form, [contenteditable], [class*="composer" i], [class*="attachment" i], [data-testid*="attachment" i], [data-testid*="upload" i]';
      const userNodes = Array.from(root.querySelectorAll(USER_BUBBLE_SEL)).filter((el) => isVis(el, 20, 12));
      const lastUser = userNodes.length ? userNodes[userNodes.length - 1] : null;
      const isAfterLastUser = (el) => {
        if (!lastUser) return true;
        if (lastUser === el || lastUser.contains(el)) return false;
        return Boolean(lastUser.compareDocumentPosition(el) & 4);
      };
      const candidates = Array.from(root.querySelectorAll('img')).filter((img) => {
        if (img.closest(UPLOAD_EXCLUDE_SEL)) return false;
        if (img.closest(USER_BUBBLE_SEL)) return false;
        if (!isAfterLastUser(img)) return false;
        if (!isVis(img, 100, 70)) return false;
        if (!img.complete || (img.naturalWidth || 0) < 140 || (img.naturalHeight || 0) < 90) return false;
        return true;
      });
      const images = [];
      const seen = new Set();
      for (const img of candidates) {
        const key = img.currentSrc || img.src || '';
        if (!key || seen.has(key)) continue;
        seen.add(key);
        try {
          const sw = img.naturalWidth || 0;
          const sh = img.naturalHeight || 0;
          if (!sw || !sh) continue;
          const maxSide = 1024;
          const scale = Math.min(1, maxSide / Math.max(sw, sh));
          const cw = Math.max(1, Math.round(sw * scale));
          const ch = Math.max(1, Math.round(sh * scale));
          const c = document.createElement('canvas');
          c.width = cw;
          c.height = ch;
          const ctx = c.getContext('2d');
          if (!ctx) continue;
          ctx.drawImage(img, 0, 0, cw, ch);
          const dataUrl = c.toDataURL('image/jpeg', 0.84);
          if (!dataUrl || !dataUrl.startsWith('data:image/') || dataUrl.length > 1800000) continue;
          images.push({
            name: `relay-output-${images.length + 1}.jpg`,
            mimeType: 'image/jpeg',
            dataUrl,
            size: Math.round((dataUrl.length * 3) / 4)
          });
          if (images.length >= 4) break;
        } catch (_) {
          // Cross-origin tainted canvas: skip gracefully
        }
      }
      return JSON.stringify({ ok: true, images });
    } catch (err) {
      return JSON.stringify({ ok: false, images: [], error: String(err && (err.message || err)) });
    }
  })();
  """#
}
