(function () {
  if (!/^(?:.+\.)?muse\.ai$/i.test(location.hostname)) return;

  const ACCOUNT_SAFETY_RE = /(?:退出登录|注销账号|注销|删除账号|永久删除|取消订阅|支付|付款|购买|充值|转账|更改邮箱|停用|封禁|绑定银行卡|log\s*out|sign\s*out|delete\s*account|deactivate|cancel\s*subscription|payment|purchase|billing|checkout|subscribe|charge|transfer|credit\s*card)/i;
  const BASE_DANGER_RE = /(?:删除|移除|清空|覆盖|格式化|重置|断开|撤销|密码|凭证|密钥|delete|remove|drop|wipe|format|reset|disconnect|revoke|password|credential|secret|token|sudo|rm\s+-rf)/i;
  const MODAL_DESTRUCTIVE_RE = /(?:删除|移除|清空|清除|重置|断开|撤销|销毁|格式化|delete|remove|clear\s+(?:all|chat|history|data)|reset|disconnect|revoke|destroy|erase|wipe)/i;
  const PROMPT_RE = /(?:允许\s*muse|直接连接|始终允许|总是允许|全部允许|允许一次|请求权限|需要您的批准|需要你的批准|是否允许|授权访问|确认执行|运行命令|执行命令|调用工具|允许.{0,24}(?:打开|连接|访问|执行|运行|读取|写入|调用|发送|创建|修改|使用)|allow\s*muse|direct\s*connection|always\s*allow|allow\s*once|permission\s*request|approval\s*required|needs\s*your\s*approval|confirm\s+(?:tool|command|action|execution|permission|access)|run\s+(?:command|tool|script)|execute\s+(?:command|tool))/i;
  const ALWAYS_BTN_RE = /^(?:总是允许此站点|总是允许|始终允许|一律允许|全部允许|always\s*allow(?:\s*this\s*site)?|allow\s*(?:always|all))$/i;
  const ONCE_BTN_RE = /^(?:允许一次|本次允许|仅允许一次|允许|允许运行|允许执行|批准|同意|确认授权|确认允许|allow\s*once|allow|approve|authorize|grant)$/i;
  const WEAK_BTN_RE = /^(?:确认|运行|执行|接受|confirm|run|accept)$/i;
  const STRONG_REJECT_RE = /^(?:(?:拒绝|不允许|不批准)[^，。！？]{0,12}|(?:deny|decline|reject|don't allow|do not allow))$/i;
  const REJECT_BTN_RE = /^(?:(?:拒绝|不允许|不批准|跳过)[^，。！？]{0,12}|取消|暂不|以后再说|(?:deny|decline|reject|don't allow|do not allow|skip|dismiss|block)|cancel|never)$/i;
  const LOGIN_WALL_RE = /(?:continue\s*with\s*meta|log\s*in\s*with\s*meta|log\s*in\s*or\s*create\s*an\s*account|log\s*in\s*or\s*sign\s*up|continue\s*with\s*email|登录或创建账户|使用\s*meta\s*账号登录)/i;

  if (window.__museAndroidBridgeInit) return;
  window.__museAndroidBridgeInit = true;

  const clickedAt = new WeakMap();
  let lastApproveAt = 0;
  let lastStatusKey = "";
  let lastQuotaKey = "";
  let lastAuthQuotaAt = 0;
  let lastBotState = "idle";
  let lastAuthState = "unknown";
  let coreAuthFailCount = 0;
  let quotaFetchInflight = false;
  let quotaFetchedAt = 0;
  let quotaLastAttemptAt = 0;
  let quotaScriptsScanned = false;
  let quotaSubActionId = "";
  let quotaPreloadModId = 0;
  let quotaTpCtx = null;
  const origFetch = window.fetch;

  function isBtnDisabled(el) {
    return Boolean(el && (el.disabled || (el.getAttribute && el.getAttribute("aria-disabled") === "true")));
  }

  function getBtnLabel(el) {
    return String((el && (el.innerText || el.textContent || (el.getAttribute && el.getAttribute("aria-label")))) || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isVisible(el) {
    if (!el || !el.isConnected || el.hidden) return false;
    if (el.closest && el.closest('[hidden], [aria-hidden="true"]')) return false;
    try {
      let cur = el;
      for (let i = 0; i < 12 && cur && cur !== document.documentElement; i++, cur = cur.parentElement) {
        const st = getComputedStyle(cur);
        if (st.display === "none" || st.visibility === "hidden" || parseFloat(st.opacity) <= 0.05) return false;
      }
    } catch (_) { return false; }
    if (!document.hidden && el.getBoundingClientRect) {
      const r = el.getBoundingClientRect();
      if (r.width < 12 || r.height < 12) return false;
    }
    return true;
  }

  function postBridge(payload) {
    try {
      if (window.MuseAndroidBridge && typeof window.MuseAndroidBridge.postMessage === "function") {
        window.MuseAndroidBridge.postMessage(JSON.stringify(payload));
        return true;
      }
    } catch (_) {}
    return false;
  }

  function reportStatusSafe(authState, botState) {
    const key = authState + "|" + botState;
    if (key === lastStatusKey) return;
    lastStatusKey = key;
    try {
      if (postBridge({ type: "status", authState: authState, botState: botState })) return;
      if (window.MuseAndroid && typeof window.MuseAndroid.reportStatus === "function") {
        window.MuseAndroid.reportStatus(authState, botState);
      }
    } catch (_) {}
  }

  function reportQuotaSafe(obj, isAuthoritative) {
    try {
      if (!obj || typeof obj !== "object") return;
      if (!isAuthoritative && lastAuthQuotaAt && (Date.now() - lastAuthQuotaAt) < 600000) {
        return;
      }
      if (isAuthoritative) lastAuthQuotaAt = Date.now();
      const dedupKey = JSON.stringify({
        u: obj.usedPercent,
        r: obj.remainingPercent,
        p: obj.planName || "",
        t: obj.resetText || "",
        x: obj.extraRemainingPercent ?? null,
      });
      if (dedupKey === lastQuotaKey) return;
      lastQuotaKey = dedupKey;
      const json = JSON.stringify(obj);
      if (postBridge({ type: "quota", quotaJson: json })) return;
      if (window.MuseAndroid && typeof window.MuseAndroid.reportQuota === "function") {
        window.MuseAndroid.reportQuota(json);
      }
    } catch (_) {}
  }

  function extractQuotaFromSubscription(node) {
    try {
      if (!node || typeof node !== "object") return null;
      const s = (node.subscription && typeof node.subscription === "object" && node.subscription.usage)
        ? node.subscription
        : node;
      const u = s.usage;
      if (!u || typeof u !== "object") return null;
      const rawUsed = typeof u.percentUsed === "number"
        ? u.percentUsed
        : (typeof u.percent_used === "number" ? u.percent_used : null);
      if (rawUsed === null || !Number.isFinite(rawUsed)) return null;
      const used = Math.min(100, Math.max(0, Math.round(rawUsed)));
      const remaining = Math.min(100, Math.max(0, 100 - used));
      const planName = String(
        (s.tier && (s.tier.name || s.tier.label)) ||
        s.subscriptionType ||
        s.subscription_type ||
        s.usageRowLabel ||
        ""
      ).trim() || null;
      const resetText = String(u.resetsAt || u.resets_at || s.statusSubtitle || "").trim() || null;
      let extraRemainingPercent = null;
      const topup = s.topup || s.extraUsage || s.extra_usage || null;
      if (topup && typeof topup === "object") {
        const exRem = typeof topup.percentRemaining === "number"
          ? topup.percentRemaining
          : (typeof topup.percent_remaining === "number" ? topup.percent_remaining : null);
        const exUsed = typeof topup.percentUsed === "number"
          ? topup.percentUsed
          : (typeof topup.percent_used === "number" ? topup.percent_used : null);
        if (exRem !== null && Number.isFinite(exRem)) {
          extraRemainingPercent = Math.min(100, Math.max(0, Math.round(exRem)));
        } else if (exUsed !== null && Number.isFinite(exUsed)) {
          extraRemainingPercent = Math.min(100, Math.max(0, 100 - Math.round(exUsed)));
        }
      }
      return {
        usedPercent: used,
        remainingPercent: remaining,
        resetText: resetText,
        planName: planName,
        extraRemainingPercent: extraRemainingPercent,
        updatedAtMs: Date.now(),
      };
    } catch (_) {
      return null;
    }
  }

  async function refreshBackendQuota(force) {
    if (quotaFetchInflight) return;
    const now = Date.now();
    if (!force && quotaFetchedAt && (now - quotaFetchedAt) < 120000) return;
    if (!force && quotaLastAttemptAt && (now - quotaLastAttemptAt) < 120000) return;
    if (lastAuthState === "logged_out") return;
    const tpGlobal = globalThis.TURBOPACK;
    if (!tpGlobal || Array.isArray(tpGlobal) || typeof tpGlobal.push !== "function") return;
    const fetchFn = typeof origFetch === "function" ? origFetch : window.fetch;
    if (typeof fetchFn !== "function") return;
    quotaLastAttemptAt = now;
    quotaFetchInflight = true;
    try {
      if (!quotaTpCtx) {
        tpGlobal.push(["__muse_android_q_init__", 999999992, (ctx) => { quotaTpCtx = ctx; }]);
        tpGlobal.push(["__muse_android_q_run__", { otherChunks: [], runtimeModuleIds: [999999992] }]);
      }
      const tp = quotaTpCtx;
      if (!tp) return;
      if (!quotaSubActionId && !quotaScriptsScanned) {
        const scripts = Array.from(document.querySelectorAll('script[src*="/_next/static/"]'));
        if (scripts.length > 0) quotaScriptsScanned = true;
        for (let i = 0; i < scripts.length; i++) {
          const src = scripts[i].src;
          if (!src) continue;
          try {
            const txt = await fetchFn.call(window, src, { cache: "force-cache" }).then((r) => r.text());
            const mPre = txt.match(/\.A\((\d+)\)\.then\(\(\{preloadHatchSettingsData\b/);
            if (mPre) quotaPreloadModId = parseInt(mPre[1], 10);
            const mAct = txt.match(/createServerReference\)\("([0-9a-f]{32,64})"[^)]*"fetchSubscriptionAction"\)/);
            if (mAct) quotaSubActionId = mAct[1];
            if (quotaPreloadModId && quotaSubActionId) break;
          } catch (_) {}
        }
      }
      if (quotaPreloadModId && typeof tp.A === "function") {
        await tp.A(quotaPreloadModId).catch(() => {});
      }
      let callServerFn = null;
      if (tp.c && typeof tp.c.values === "function") {
        for (const m of tp.c.values()) {
          if (m && m.exports && typeof m.exports.callServer === "function") {
            callServerFn = m.exports.callServer;
            break;
          }
        }
      }
      const aid = quotaSubActionId || "40e0249eeae158685b6a8d0c3b203f53dd4f2c7d63";
      if (callServerFn && aid) {
        const res = await callServerFn(aid, [{ includeAgreement: true }]);
        const mapped = extractQuotaFromSubscription(res);
        if (mapped) {
          quotaFetchedAt = Date.now();
          reportQuotaSafe(mapped, true);
        }
      }
    } catch (_) {
      // Never affect login status if a rotated Turbopack action or transient request fails.
    } finally {
      quotaFetchInflight = false;
    }
  }
  window.__museRefreshBackendQuota = refreshBackendQuota;

  function triggerRealClick(btn) {
    try { btn.focus && btn.focus({ preventScroll: true }); } catch (_) {}
    try {
      const r = btn.getBoundingClientRect ? btn.getBoundingClientRect() : null;
      const cx = r && r.width > 0 ? Math.round(r.left + r.width / 2) : 1;
      const cy = r && r.height > 0 ? Math.round(r.top + r.height / 2) : 1;
      const base = { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy, button: 0 };
      if (typeof PointerEvent === "function") {
        btn.dispatchEvent(new PointerEvent("pointerdown", Object.assign({ pointerId: 1, pointerType: "mouse", isPrimary: true, buttons: 1 }, base)));
      }
      btn.dispatchEvent(new MouseEvent("mousedown", Object.assign({ buttons: 1 }, base)));
      if (typeof PointerEvent === "function") {
        btn.dispatchEvent(new PointerEvent("pointerup", Object.assign({ pointerId: 1, pointerType: "mouse", isPrimary: true, buttons: 0 }, base)));
      }
      btn.dispatchEvent(new MouseEvent("mouseup", Object.assign({ buttons: 0 }, base)));
    } catch (_) {}
    try {
      if (btn.isConnected && !isBtnDisabled(btn)) {
        if (typeof btn.click === "function") btn.click();
        else btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
      }
    } catch (_) {}
  }

  function findApprovalCandidate() {
    const btns = Array.from(document.querySelectorAll('button, [role="button"]')).filter((b) => !isBtnDisabled(b) && isVisible(b));
    const tail = btns.slice(-80);
    const preferAlways = window.__museAutoApprovePreferAlways === true;
    const allowAll = window.__museAutoApproveAllTools === true;
    const DESTRUCTIVE_CMD_RE = /\brm\s+-[a-z]*r[a-z]*f|\bdrop\s+(?:table|database)\b|\btruncate\s+table\b|\bmkfs\b|清空全部|永久删除|删除所有|重置密码|修改密码/i;

    for (let i = tail.length - 1; i >= 0; i--) {
      const btn = tail[i];
      if (btn.closest && btn.closest("header, nav, footer, pre, code, [contenteditable], form")) continue;
      const txt = getBtnLabel(btn);
      if (!txt || txt.length > 36) continue;
      const isAlways = ALWAYS_BTN_RE.test(txt);
      const isOnce = ONCE_BTN_RE.test(txt);
      const isWeak = WEAK_BTN_RE.test(txt);
      if (!isAlways && !isOnce && !isWeak) continue;

      let container = btn.parentElement;
      let depth = 0;
      let matchedText = "";
      let siblingBtns = [];
      let isDialogScope = false;
      while (container && depth < 8 && container !== document.body) {
        const sBtns = Array.from(container.querySelectorAll('button, [role="button"]')).filter((b) => !isBtnDisabled(b) && isVisible(b));
        if (sBtns.length <= 12 && sBtns.some((b) => REJECT_BTN_RE.test(getBtnLabel(b)))) {
          const cText = (container.innerText || container.textContent || "").trim();
          if (cText.length >= 10 && cText.length <= 4500 && PROMPT_RE.test(cText)) {
            matchedText = cText;
            siblingBtns = sBtns;
            isDialogScope = Boolean(
              container.closest && container.closest('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog, [class*="confirm" i], [class*="modal" i]')
            );
            break;
          }
        }
        container = container.parentElement;
        depth++;
      }
      if (!matchedText) continue;
      const hasStrongRej = siblingBtns.some((b) => STRONG_REJECT_RE.test(getBtnLabel(b)));
      if (isWeak && !hasStrongRej) continue;
      if (ACCOUNT_SAFETY_RE.test(matchedText)) continue;
      if (BASE_DANGER_RE.test(txt)) continue;
      if ((isDialogScope || isWeak) && MODAL_DESTRUCTIVE_RE.test(matchedText)) continue;
      if (!allowAll && DESTRUCTIVE_CMD_RE.test(matchedText)) continue;

      const alwaysBtn = siblingBtns.find((b) => ALWAYS_BTN_RE.test(getBtnLabel(b)));
      const onceBtn = siblingBtns.find((b) => ONCE_BTN_RE.test(getBtnLabel(b)));
      const chosen = preferAlways ? (alwaysBtn || onceBtn || btn) : (onceBtn || alwaysBtn || btn);
      if (!chosen || isBtnDisabled(chosen)) continue;
      const prevClick = clickedAt.get(chosen) || 0;
      if (Date.now() - prevClick < 3000) continue;
      return { button: chosen, label: getBtnLabel(chosen) };
    }
    return null;
  }

  /**
   * Extracts recent conversation text cleanly for Cross-Account Continue Handoff.
   */
  window.__museExtractTranscript = function () {
    try {
      const selectors = [
        '[data-testid*="message" i]',
        '[data-message-author-role]',
        'article',
        'main [class*="message" i]',
      ];
      let blocks = [];
      for (const sel of selectors) {
        const found = Array.from(document.querySelectorAll(sel))
          .map((el) => (el.innerText || "").trim())
          .filter((t) => t.length >= 4 && t.length <= 2400);
        if (found.length >= 1) {
          blocks = found.slice(-8);
          break;
        }
      }
      if (blocks.length === 0) {
        const mainEl = document.querySelector("main") || document.body;
        const raw = ((mainEl && mainEl.innerText) || "").trim();
        return raw.slice(-3400);
      }
      return blocks.join("\n\n---\n\n").slice(-3600);
    } catch (_) {
      return "";
    }
  };

  /**
   * React-safe text insertion into Muse's active composer (textarea or contenteditable).
   */
  window.__museFillComposer = function (text) {
    try {
      if (typeof text !== "string" || !text.length) return false;
      const ta = Array.from(document.querySelectorAll("textarea")).find((el) => !el.disabled && isVisible(el));
      if (ta) {
        ta.focus();
        const proto = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value");
        const nextVal = ta.value ? (ta.value + "\n" + text) : text;
        if (proto && typeof proto.set === "function") {
          proto.set.call(ta, nextVal);
        } else {
          ta.value = nextVal;
        }
        ta.dispatchEvent(new Event("input", { bubbles: true }));
        ta.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      }
      const ce = Array.from(document.querySelectorAll('[contenteditable="true"]')).find((el) => isVisible(el));
      if (ce) {
        ce.focus();
        const existing = (ce.innerText || "").trim();
        ce.innerText = existing ? (existing + "\n" + text) : text;
        ce.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
        return true;
      }
      return false;
    } catch (_) {
      return false;
    }
  };

  function scanPage() {
    try {
      const path = (location.pathname || "").toLowerCase();
      const bodyText = (document.body && document.body.innerText ? document.body.innerText : "").slice(0, 6000);
      const hasComposer = Array.from(document.querySelectorAll('textarea, [contenteditable="true"]')).some((el) => {
        if (el.disabled) return false;
        try {
          const cs = getComputedStyle(el);
          if (cs.display === "none" || cs.visibility === "hidden") return false;
        } catch (_) {}
        return el.getBoundingClientRect().width > 100 || document.hidden;
      });
      const hasAppChrome = !!document.querySelector(
        '[data-hatch-avatar-host], [data-hatch-media-owner="avatar-layer"], nav a[href*="/settings"], a[href*="/spaces"], button[aria-label*="New chat" i], button[aria-label*="新对话"]'
      );
      const hasLoginForm = !!document.querySelector(
        'input[type="email"], input[name="email"], input[autocomplete="email"], input[autocomplete="username"], input[autocomplete="one-time-code"]'
      );

      // Hardened login-wall check (mirrors desktop anti-false-logout fix):
      // never flag logged_out from transient 403s or normal chat text mentioning login/verification codes.
      const isExplicitLoginRoute = /^\/(?:login|signin|signup|auth)\b/.test(path) || /auth\.meta\.com/i.test(location.hostname);
      const isVisibleLoginWall = !hasComposer && !hasAppChrome && hasLoginForm && bodyText.length < 4000 && LOGIN_WALL_RE.test(bodyText);
      const isConfirmedAuthFail = !hasComposer && !hasAppChrome && coreAuthFailCount >= 2;
      const isLogin = isExplicitLoginRoute || isVisibleLoginWall || isConfirmedAuthFail;
      const authState = isLogin ? "logged_out" : (hasComposer || hasAppChrome ? "authenticated" : "unknown");

      const approval = !isLogin ? findApprovalCandidate() : null;
      if (approval && window.__museAutoApproveEnabled === true && Date.now() - lastApproveAt > 1200) {
        lastApproveAt = Date.now();
        clickedAt.set(approval.button, lastApproveAt);
        triggerRealClick(approval.button);
        try {
          if (!postBridge({ type: "autoApproved", label: approval.label }) &&
              window.MuseAndroid && typeof window.MuseAndroid.reportAutoApproved === "function") {
            window.MuseAndroid.reportAutoApproved(approval.label);
          }
        } catch (_) {}
      }

      const stopBtn = document.querySelector(
        'button[aria-label*="Stop" i], button[aria-label*="停止"], [data-testid*="stop" i]'
      );
      const botState = approval && window.__museAutoApproveEnabled !== true
        ? "needs_auth"
        : (stopBtn && isVisible(stopBtn) ? "working" : "idle");
      if (authState !== "unknown") {
        const prevAuth = lastAuthState;
        const prevBot = lastBotState;
        lastAuthState = authState;
        lastBotState = botState;
        reportStatusSafe(authState, botState);
        if (authState === "authenticated") {
          if (prevAuth !== "authenticated" && !quotaFetchedAt && !quotaLastAttemptAt) {
            setTimeout(() => { void refreshBackendQuota(false); }, 1800);
          } else if (prevBot === "working" && botState === "idle") {
            setTimeout(() => { void refreshBackendQuota(true); }, 2500);
          } else if (
            !document.hidden &&
            (!quotaFetchedAt || (Date.now() - quotaFetchedAt) >= 120000) &&
            (!quotaLastAttemptAt || (Date.now() - quotaLastAttemptAt) >= 120000)
          ) {
            void refreshBackendQuota(false);
          }
        }
      }

      // Lightweight quota text scrape when settings / usage banner is visible
      const pctMatch = bodyText.match(/(?:已使用|used)[^\d%]{0,16}(\d{1,3})\s*%/i);
      const remMatch = bodyText.match(/(?:剩余|remaining)[^\d%]{0,16}(\d{1,3})\s*%/i);
      if (pctMatch || remMatch) {
        const clampedPct = pctMatch ? Math.min(100, Math.max(0, Number(pctMatch[1]))) : null;
        const clampedRem = remMatch ? Math.min(100, Math.max(0, Number(remMatch[1]))) : null;
        const used = clampedPct !== null ? clampedPct : (100 - clampedRem);
        const remaining = clampedRem !== null ? clampedRem : (100 - used);
        reportQuotaSafe({
          usedPercent: used,
          remainingPercent: remaining,
          updatedAtMs: Date.now(),
        });
      }
    } catch (_) {}
  }

  // Intercept JSON responses for Muse usage/quota and core auth endpoints only
  if (typeof origFetch === "function") {
    window.fetch = function (...args) {
      const p = origFetch.apply(this, args);
      try {
        const reqUrl = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url ? args[0].url : "");
        let reqPath = "";
        try {
          const parsed = new URL(reqUrl || "", location.origin);
          if (parsed.origin === location.origin) reqPath = parsed.pathname;
        } catch (_) {}

        if (reqPath === "/api/client-version" || reqPath === "/api/auth/check") {
          p.then((res) => {
            if (res && res.status === 401) {
              coreAuthFailCount += 1;
            } else if (res && res.ok) {
              coreAuthFailCount = 0;
            }
          }).catch(() => {});
        } else if (reqPath.startsWith("/api/chat") || reqPath.startsWith("/api/messages")) {
          p.then((res) => {
            if (res && res.ok) coreAuthFailCount = 0;
          }).catch(() => {});
        }

        if (/usage|quota|limit|billing|plan/i.test(reqUrl)) {
          p.then((res) => {
            try {
              const ct = (res.headers && res.headers.get("content-type")) || "";
              if (!res.ok || !ct.includes("json")) return;
              res.clone().json().then((data) => {
                if (!data || typeof data !== "object") return;
                const flat = JSON.stringify(data);
                const usedM = flat.match(/"(?:percent_used|used_percent|usage_percent|usedPercent)"\s*:\s*(\d+(?:\.\d+)?)/i);
                const remM = flat.match(/"(?:percent_remaining|remaining_percent|remainingPercent)"\s*:\s*(\d+(?:\.\d+)?)/i);
                if (usedM || remM) {
                  const used = usedM ? Math.round(Number(usedM[1])) : Math.max(0, 100 - Math.round(Number(remM[1])));
                  const remaining = remM ? Math.round(Number(remM[1])) : Math.max(0, 100 - used);
                  reportQuotaSafe({
                    usedPercent: Math.min(100, Math.max(0, used)),
                    remainingPercent: Math.min(100, Math.max(0, remaining)),
                    updatedAtMs: Date.now(),
                  }, true);
                }
              }).catch(() => {});
            } catch (_) {}
          }).catch(() => {});
        }
      } catch (_) {}
      return p;
    };
  }

  // Keep recently created Blob objects alive briefly so synchronous URL.revokeObjectURL
  // after <a download>.click() does not race with Android WebView's DownloadListener.
  if (!window.__museBlobRegistry) {
    const registry = new Map();
    window.__museBlobRegistry = registry;
    try {
      const origCreate = URL.createObjectURL.bind(URL);
      const origRevoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = function (obj) {
        const u = origCreate(obj);
        try {
          if (typeof Blob !== "undefined" && obj instanceof Blob) {
            registry.set(u, obj);
            while (registry.size > 16) {
              const oldest = registry.keys().next().value;
              if (!oldest) break;
              registry.delete(oldest);
            }
          }
        } catch (_) {}
        return u;
      };
      URL.revokeObjectURL = function (u) {
        if (registry.has(u)) {
          setTimeout(() => {
            registry.delete(u);
            try { origRevoke(u); } catch (_) {}
          }, 60000);
          return;
        }
        return origRevoke(u);
      };
    } catch (_) {}
  }

  function requestNativeDownload(url, fileName, mimeType) {
    if (!url || typeof url !== "string") return false;
    if (postBridge({ type: "download_request", url: url, fileName: fileName || "", mimeType: mimeType || "" })) {
      return true;
    }
    if (window.MuseAndroid && typeof window.MuseAndroid.reportDownloadRequest === "function") {
      try {
        window.MuseAndroid.reportDownloadRequest(url, fileName || "", mimeType || "");
        return true;
      } catch (_) {}
    }
    return false;
  }

  function maybeInterceptAnchorDownload(anchor) {
    if (!anchor || anchor.tagName !== "A") return false;
    const rawHref = anchor.href || anchor.getAttribute("href") || "";
    if (!rawHref) return false;
    const dlName = (anchor.getAttribute("download") || anchor.download || "").trim();
    if (rawHref.startsWith("blob:")) {
      return requestNativeDownload(rawHref, dlName, "");
    }
    if (rawHref.startsWith("data:")) {
      // Respect MuseJsBridge's 700,000-char WebMessage cap so oversized data: URLs fall back cleanly
      if (rawHref.length > 680000) return false;
      return requestNativeDownload(rawHref, dlName, "");
    }
    if (anchor.hasAttribute("download") && rawHref.startsWith("https://")) {
      return requestNativeDownload(rawHref, dlName, "");
    }
    return false;
  }

  // Intercept both programmatic `a.click()` and user-clicked `<a download>` links so blob:/data:
  // document downloads (e.g. .ovpn, .txt, .js) preserve exact filenames and never get silently dropped.
  if (!window.__museAnchorDownloadHooked) {
    window.__museAnchorDownloadHooked = true;
    try {
      const origAnchorClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        try {
          if (maybeInterceptAnchorDownload(this)) return;
        } catch (_) {}
        return origAnchorClick.apply(this, arguments);
      };
    } catch (_) {}
    try {
      document.addEventListener("click", function (ev) {
        try {
          const target = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
          if (target && maybeInterceptAnchorDownload(target)) {
            ev.preventDefault();
            ev.stopPropagation();
          }
        } catch (_) {}
      }, true);
    } catch (_) {}
  }

  window.__museExportBlobDownload = async function (transferId, url, suggestedName, mimeType) {
    const sendChunk = (chunk) => {
      if (postBridge({ type: "download_chunk", transferId: transferId, chunk: chunk })) return;
      if (window.MuseAndroid && typeof window.MuseAndroid.reportDownloadChunk === "function") {
        window.MuseAndroid.reportDownloadChunk(transferId, chunk);
      }
    };
    const sendEnd = (name, mime) => {
      if (postBridge({ type: "download_end", transferId: transferId, fileName: name || "", mimeType: mime || "" })) return;
      if (window.MuseAndroid && typeof window.MuseAndroid.reportDownloadEnd === "function") {
        window.MuseAndroid.reportDownloadEnd(transferId, name || "", mime || "");
      }
    };
    const sendError = (msg) => {
      if (postBridge({ type: "download_error", transferId: transferId, message: String(msg || "unknown") })) return;
      if (window.MuseAndroid && typeof window.MuseAndroid.reportDownloadError === "function") {
        window.MuseAndroid.reportDownloadError(transferId, String(msg || "unknown"));
      }
    };

    try {
      let blob = window.__museBlobRegistry && window.__museBlobRegistry.get(url);
      if (!blob) {
        const res = await origFetch(url);
        if (!res.ok) throw new Error("HTTP " + res.status);
        blob = await res.blob();
      }
      const CHUNK_SIZE = 384 * 1024;
      const total = blob.size || 0;
      for (let offset = 0; offset < total; offset += CHUNK_SIZE) {
        const slice = blob.slice(offset, Math.min(offset + CHUNK_SIZE, total));
        const b64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          const timer = setTimeout(() => {
            try { reader.abort(); } catch (_) {}
            reject(new Error("FileReader timeout"));
          }, 30000);
          reader.onload = () => {
            clearTimeout(timer);
            const out = String(reader.result || "");
            const idx = out.indexOf(",");
            resolve(idx >= 0 ? out.slice(idx + 1) : out);
          };
          reader.onabort = () => {
            clearTimeout(timer);
            reject(new Error("FileReader aborted"));
          };
          reader.onerror = () => {
            clearTimeout(timer);
            reject(reader.error || new Error("FileReader error"));
          };
          reader.readAsDataURL(slice);
        });
        if (b64) sendChunk(b64);
      }
      sendEnd(suggestedName || "", (blob && blob.type) || mimeType || "");
    } catch (err) {
      sendError(err && err.message ? err.message : String(err));
    }
  };

  function parseRgbColor(bg) {
    if (!bg || bg === "transparent" || bg === "rgba(0, 0, 0, 0)") return null;
    const m = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    if (m[4] !== undefined && parseFloat(m[4]) < 0.1) return null;
    const r = Number(m[1]);
    const g = Number(m[2]);
    const b = Number(m[3]);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    return { r, g, b, lum, chroma };
  }

  function hasLightChromaticSurface(el) {
    let cur = el;
    let depth = 0;
    while (cur && cur.nodeType === 1 && depth < 5) {
      if (cur.hasAttribute("data-muse-dark-bg")) return false;
      const bg = parseRgbColor(getComputedStyle(cur).backgroundColor);
      if (bg) {
        return bg.lum > 0.65 && bg.chroma >= 42;
      }
      cur = cur.parentElement;
      depth += 1;
    }
    return false;
  }

  let darkCheckedNodes = new WeakSet();

  function clearDarkModeTags() {
    darkCheckedNodes = new WeakSet();
    document.querySelectorAll("[data-muse-dark-bg], [data-muse-dark-fg]").forEach((el) => {
      el.removeAttribute("data-muse-dark-bg");
      el.removeAttribute("data-muse-dark-fg");
    });
  }

  const DARK_SURFACE_SELECTOR =
    "body, main, header, nav, aside, footer, section, article, div, form, textarea, input, button, ul, ol, li, p, span, strong, b, em, i, code, pre, blockquote, h1, h2, h3, h4, h5, h6, a, label, small, dd, dt, figcaption, summary, table, tr, td, th";

  function tagDarkModeSurfaces() {
    try {
      if (document.documentElement.getAttribute("data-muse-dark") !== "1") return;
      // Scan from newest/bottom nodes upward with a per-pass budget of newly inspected nodes,
      // so long chat threads never leave newly streamed messages untagged.
      tagDarkNodes(document.querySelectorAll(DARK_SURFACE_SELECTOR), 1200);
    } catch (_) {}
  }

  // Classifies not-yet-checked nodes (last to first) and tags light surfaces / dark text.
  // Returns how many nodes were inspected.
  function tagDarkNodes(nodes, maxInspected) {
      let inspected = 0;
      // Batch reads first, then writes, to avoid forced synchronous style recalculation thrashing
      const toBg1 = [];
      const toBg2 = [];
      const toFg = [];
      for (let i = nodes.length - 1; i >= 0 && inspected < maxInspected; i--) {
        const el = nodes[i];
        if (!el || el.nodeType !== 1 || darkCheckedNodes.has(el)) continue;
        darkCheckedNodes.add(el);
        inspected += 1;
        const hasBgTag = el.hasAttribute("data-muse-dark-bg");
        const hasFgTag = el.hasAttribute("data-muse-dark-fg");
        if (hasBgTag && hasFgTag) continue;
        const cs = getComputedStyle(el);
        if (!hasBgTag) {
          const bg = parseRgbColor(cs.backgroundColor);
          if (bg && bg.lum > 0.72 && bg.chroma < 42) {
            if (bg.lum > 0.92) toBg1.push(el);
            else toBg2.push(el);
          }
        }
        if (!hasFgTag) {
          const fg = parseRgbColor(cs.color);
          if (fg && fg.lum < 0.42 && fg.chroma < 45 && !hasLightChromaticSurface(el)) {
            toFg.push(el);
          }
        }
      }
      for (let i = 0; i < toBg1.length; i++) toBg1[i].setAttribute("data-muse-dark-bg", "1");
      for (let i = 0; i < toBg2.length; i++) toBg2[i].setAttribute("data-muse-dark-bg", "2");
      for (let i = 0; i < toFg.length; i++) toFg[i].setAttribute("data-muse-dark-fg", "1");
      return inspected;
  }

  // Elements the page adds (menus opened from a reply's "…" button, dialogs, popovers, toasts)
  // are tagged inside the MutationObserver callback, which runs before the next paint, so they
  // never flash light until the 1.6 s interval catches up. Portals often mount first and get
  // their colour class a frame later, so for 300 ms new subtrees are also watched for class /
  // style changes (re-tagged in the same pre-paint callback), and checked once more on the next
  // frame and after 150 ms. Each callback inspects at most 400 nodes; anything beyond that is
  // left to the interval scan, so long streamed replies stay cheap.
  const DARK_MUTATION_BUDGET = 400;
  let darkObserver = null;
  let darkRecheckRoots = [];
  let darkRecheckScheduled = false;

  function collectDarkSubtree(root, out) {
    if (!root || root.nodeType !== 1 || !root.isConnected) return;
    if (root.matches && root.matches(DARK_SURFACE_SELECTOR)) out.push(root);
    const inner = root.querySelectorAll ? root.querySelectorAll(DARK_SURFACE_SELECTOR) : [];
    for (let i = 0; i < inner.length; i++) out.push(inner[i]);
  }

  function tagDarkRoots(roots, forget) {
    const nodes = [];
    for (let i = 0; i < roots.length; i++) collectDarkSubtree(roots[i], nodes);
    if (forget) {
      // Re-check: drop the "already checked" mark on nodes that are still untagged.
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (!el.hasAttribute("data-muse-dark-bg") || !el.hasAttribute("data-muse-dark-fg")) darkCheckedNodes.delete(el);
      }
    }
    // tagDarkNodes walks last to first; reverse so the earliest added (outermost) nodes go first.
    nodes.reverse();
    tagDarkNodes(nodes, DARK_MUTATION_BUDGET);
  }

  // Short-lived watcher for class/style changes on freshly added subtrees (at most 8 at a time).
  let darkAttrWatchers = 0;
  function watchNewRootStyles(roots) {
    if (typeof MutationObserver !== "function") return;
    for (let i = 0; i < roots.length && darkAttrWatchers < 8; i++) {
      const root = roots[i];
      if (!root || root.nodeType !== 1) continue;
      darkAttrWatchers += 1;
      const mo = new MutationObserver((records) => {
        try {
          if (document.documentElement.getAttribute("data-muse-dark") !== "1") return;
          const targets = [];
          for (let r = 0; r < records.length; r++) {
            const t = records[r].target;
            if (t && t.nodeType === 1 && targets.indexOf(t) < 0) targets.push(t);
          }
          if (targets.length) tagDarkRoots(targets, true);
        } catch (_) {}
      });
      mo.observe(root, { attributes: true, attributeFilter: ["class", "style"], subtree: true });
      setTimeout(() => {
        mo.disconnect();
        darkAttrWatchers -= 1;
      }, 300);
    }
  }

  function scheduleDarkRecheck(roots) {
    for (let i = 0; i < roots.length && darkRecheckRoots.length < 64; i++) darkRecheckRoots.push(roots[i]);
    if (darkRecheckScheduled) return;
    darkRecheckScheduled = true;
    const run = (final) => {
      try {
        if (document.documentElement.getAttribute("data-muse-dark") !== "1") return;
        tagDarkRoots(darkRecheckRoots, true);
      } catch (_) {
      } finally {
        if (final) {
          darkRecheckRoots = [];
          darkRecheckScheduled = false;
        }
      }
    };
    requestAnimationFrame(() => run(false));
    setTimeout(() => run(true), 150);
  }

  function startDarkObserver() {
    if (darkObserver || typeof MutationObserver !== "function") return;
    darkObserver = new MutationObserver((records) => {
      try {
        if (document.documentElement.getAttribute("data-muse-dark") !== "1") return;
        const roots = [];
        for (let r = 0; r < records.length; r++) {
          const added = records[r].addedNodes;
          for (let i = 0; i < added.length; i++) {
            const n = added[i];
            if (n.nodeType === 1 && n.id !== "muse-switcher-dark-css") roots.push(n);
          }
        }
        if (!roots.length) return;
        tagDarkRoots(roots, false);
        watchNewRootStyles(roots);
        scheduleDarkRecheck(roots);
      } catch (_) {}
    });
    darkObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  function stopDarkObserver() {
    if (darkObserver) {
      darkObserver.disconnect();
      darkObserver = null;
    }
    darkRecheckRoots = [];
    darkRecheckScheduled = false;
  }

  window.__museApplyDarkTheme = function (enabled) {
    try {
      const dark = Boolean(enabled);
      document.documentElement.style.colorScheme = dark ? "dark" : "light";
      let styleEl = document.getElementById("muse-switcher-dark-css");
      if (!dark) {
        stopDarkObserver();
        document.documentElement.removeAttribute("data-muse-dark");
        if (styleEl) styleEl.remove();
        clearDarkModeTags();
        return;
      }
      // Check if Muse natively switched to dark mode; only apply non-destructive dark CSS if page is still light
      document.documentElement.removeAttribute("data-muse-dark");
      const bodyC = document.body ? parseRgbColor(getComputedStyle(document.body).backgroundColor) : null;
      const htmlC = parseRgbColor(getComputedStyle(document.documentElement).backgroundColor);
      const effectiveLum = bodyC !== null ? bodyC.lum : (htmlC !== null ? htmlC.lum : null);
      if (effectiveLum !== null && effectiveLum < 0.35) {
        stopDarkObserver();
        if (styleEl) styleEl.remove();
        clearDarkModeTags();
        return;
      }
      // Non-destructive CSS dark theming: NEVER use filter: invert/hue-rotate on html,
      // because CSS hue-rotate(180deg) clamps saturated reds into pink even when double-inverted on <img>.
      if (!styleEl) {
        styleEl = document.createElement("style");
        styleEl.id = "muse-switcher-dark-css";
        styleEl.textContent = [
          'html[data-muse-dark="1"], html[data-muse-dark="1"] body { background-color: #141518 !important; color: #eceef2 !important; }',
          'html[data-muse-dark="1"] [data-muse-dark-bg="1"] { background-color: #141518 !important; border-color: rgba(255,255,255,0.10) !important; }',
          'html[data-muse-dark="1"] [data-muse-dark-bg="2"] { background-color: #1f2228 !important; border-color: rgba(255,255,255,0.12) !important; }',
          'html[data-muse-dark="1"] [data-muse-dark-fg="1"] { color: #eceef2 !important; }',
          'html[data-muse-dark="1"] strong[data-muse-dark-fg="1"], html[data-muse-dark="1"] b[data-muse-dark-fg="1"] { color: #f8fafc !important; }',
          'html[data-muse-dark="1"] textarea, html[data-muse-dark="1"] input { background-color: #1f2228 !important; color: #eceef2 !important; border-color: rgba(255,255,255,0.14) !important; }',
          'html[data-muse-dark="1"] textarea::placeholder, html[data-muse-dark="1"] input::placeholder { color: #8c929e !important; }',
        ].join("\n");
        (document.head || document.documentElement).appendChild(styleEl);
      }
      darkCheckedNodes = new WeakSet();
      document.documentElement.setAttribute("data-muse-dark", "1");
      tagDarkModeSurfaces();
      startDarkObserver();
    } catch (_) {}
  };

  if (typeof window.__museDarkModeEnabled === "boolean") {
    window.__museApplyDarkTheme(window.__museDarkModeEnabled);
  }

  // Reading-history scroll guard for mobile WebView: blocks unsolicited scroll-to-bottom yanks while reading older messages
  (function () {
    if (window.__museScrollGuardInstalled) return;
    window.__museScrollGuardInstalled = true;
    let userReadingHistory = false;
    let lockedScroller = null;
    let prevLockedDist = null;
    let lastLockedScrollHeight = 0;
    let lockedGrowObserver = null;
    let lastUserScrollInputTs = 0;
    let lastUserDownScrollTs = 0;
    let lastUserNavClickTs = 0;
    let lastTouchY = null;
    let lastPath = location.pathname + location.search;

    const scrollTopDesc = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop");
    const origGetScrollTop = scrollTopDesc && typeof scrollTopDesc.get === "function" ? scrollTopDesc.get : null;
    const origSetScrollTop = scrollTopDesc && typeof scrollTopDesc.set === "function" ? scrollTopDesc.set : null;
    const getScrollTop = (el) => {
      try { return origGetScrollTop ? origGetScrollTop.call(el) : (el.scrollTop || 0); } catch (_) { return 0; }
    };
    const isColRev = (el) => {
      try { return getComputedStyle(el).flexDirection === "column-reverse"; } catch (_) { return false; }
    };
    const isMainFeedScroller = (el) => {
      if (!el || el.nodeType !== 1 || !el.isConnected) return false;
      if (el === document.body || el === document.documentElement) return false;
      if (el.closest && el.closest('nav, aside, header, footer, form, pre, code, [role="dialog"], [role="menu"], [contenteditable]')) return false;
      const ch = el.clientHeight || 0;
      const sh = el.scrollHeight || 0;
      if (ch < 180 || sh <= ch + 40) return false;
      try {
        const r = el.getBoundingClientRect();
        if (r.width < 200) return false;
        const st = getComputedStyle(el);
        return /(auto|scroll|overlay)/.test(st.overflowY || st.overflow || "");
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
      let cur = node && node.nodeType === 1 ? node : node && node.parentElement;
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
        if (typeof MutationObserver === "function") {
          lockedGrowObserver = new MutationObserver(() => {
            if (!userReadingHistory || !lockedScroller || !lockedScroller.isConnected) return;
            const nextSh = lockedScroller.scrollHeight || 0;
            const dh = nextSh - lastLockedScrollHeight;
            lastLockedScrollHeight = nextSh;
            if (dh > 0 && dh < 800 && isColRev(lockedScroller)) {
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
      }
    };

    document.addEventListener("touchstart", (ev) => {
      resetIfRouteChanged();
      lastTouchY = ev.touches && ev.touches.length === 1 ? ev.touches[0].clientY : null;
    }, { capture: true, passive: true });

    document.addEventListener("touchmove", (ev) => {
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
    document.addEventListener("touchend", clearTouch, { capture: true, passive: true });
    document.addEventListener("touchcancel", clearTouch, { capture: true, passive: true });

    document.addEventListener("pointerdown", (ev) => {
      const now = Date.now();
      lastUserScrollInputTs = now;
      const btn = ev.target && ev.target.closest ? ev.target.closest('button, [role="button"], a[href]') : null;
      if (btn) {
        const lbl = ((btn.getAttribute("aria-label") || "") + " " + (btn.getAttribute("title") || "") + " " + (btn.textContent || "")).toLowerCase();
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

    document.addEventListener("scroll", (ev) => {
      resetIfRouteChanged();
      const sc = ev.target;
      if (!isMainFeedScroller(sc)) return;
      const d = distFromBottom(sc);
      const now = Date.now();
      if (userReadingHistory && sc === lockedScroller) {
        if (prevLockedDist !== null && d < prevLockedDist - 1 && now - lastUserDownScrollTs < 450) {
          lastUserDownScrollTs = now;
        }
        prevLockedDist = d;
        if (d <= 20 && (now - lastUserDownScrollTs < 650 || now - lastUserNavClickTs < 450)) {
          unlockFeed();
        }
      } else if (!userReadingHistory && d > 60 && now - lastUserScrollInputTs < 600) {
        lockFeed(sc);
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
        Object.defineProperty(Element.prototype, "scrollTop", {
          configurable: true,
          enumerable: scrollTopDesc.enumerable,
          get() { return origGetScrollTop.call(this); },
          set(val) {
            const num = Number(val);
            if (shouldBlockProgrammaticScroll(this, isJumpToBottom(this, num), false)) return;
            origSetScrollTop.call(this, val);
          },
        });
      } catch (_) {}
    }
    const origScrollIntoView = Element.prototype.scrollIntoView;
    if (typeof origScrollIntoView === "function") {
      Element.prototype.scrollIntoView = function (...args) {
        if (shouldBlockProgrammaticScroll(this, true, true)) return;
        return origScrollIntoView.apply(this, args);
      };
    }
    const wrapScrollTo = (origFn) => function (...args) {
      let targetTop = null;
      if (args.length >= 2 && typeof args[1] === "number") targetTop = args[1];
      else if (args[0] && typeof args[0] === "object" && typeof args[0].top === "number") targetTop = args[0].top;
      if (shouldBlockProgrammaticScroll(this, targetTop !== null && isJumpToBottom(this, targetTop), false)) return;
      return origFn.apply(this, args);
    };
    if (typeof Element.prototype.scrollTo === "function") Element.prototype.scrollTo = wrapScrollTo(Element.prototype.scrollTo);
    if (typeof Element.prototype.scroll === "function") Element.prototype.scroll = wrapScrollTo(Element.prototype.scroll);
    const origScrollBy = Element.prototype.scrollBy;
    if (typeof origScrollBy === "function") {
      Element.prototype.scrollBy = function (...args) {
        let dy = 0;
        if (args.length >= 2 && typeof args[1] === "number") dy = args[1];
        else if (args[0] && typeof args[0] === "object" && typeof args[0].top === "number") dy = args[0].top;
        if (shouldBlockProgrammaticScroll(this, dy > 8 && isJumpToBottom(this, getScrollTop(this) + dy), false)) return;
        return origScrollBy.apply(this, args);
      };
    }
  })();

  let lastDarkRoute = location.href;
  setInterval(function () {
    scanPage();
    if (window.__museDarkModeEnabled === true) {
      if (location.href !== lastDarkRoute) {
        lastDarkRoute = location.href;
        window.__museApplyDarkTheme(true);
      } else if (document.documentElement.getAttribute("data-muse-dark") === "1") {
        tagDarkModeSurfaces();
      }
    }
  }, 1600);
  setTimeout(scanPage, 600);
})();
