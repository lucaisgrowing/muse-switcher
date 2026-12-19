(function () {
  if (!/^(?:.+\.)?muse\.ai$/i.test(location.hostname)) return;

  const ACCOUNT_SAFETY_RE = /(?:退出登录|注销账号|删除账号|永久删除账号|取消订阅|支付|付款|绑定银行卡|log\s*out|sign\s*out|delete\s*account|deactivate\s*account|cancel\s*subscription|payment|billing|credit\s*card)/i;
  const BASE_DANGER_RE = /(?:删除|移除|清空|覆盖|格式化|重置|密码|凭证|密钥|delete|remove|drop|wipe|format|reset|password|credential|secret|token|sudo|rm\s+-rf)/i;
  const PROMPT_RE = /(?:允许\s*muse|直接连接|始终允许|总是允许|允许一次|请求权限|需要您的批准|需要你的批准|是否允许|授权访问|确认执行|允许.{0,24}(?:打开|连接|访问|执行|运行|读取|写入|调用|发送|创建|修改|使用)|allow\s*muse|direct\s*connection|always\s*allow|allow\s*once|permission\s*request|approval\s*required|needs\s*your\s*approval|confirm\s*action)/i;
  const ALWAYS_BTN_RE = /^(?:总是允许此站点|总是允许|始终允许|一律允许|全部允许|always\s*allow(?:\s*this\s*site)?|allow\s*always)$/i;
  const ONCE_BTN_RE = /^(?:允许一次|允许|批准|同意|确认|继续|allow\s*once|allow|approve|confirm|accept|continue)$/i;
  const LOGIN_WALL_RE = /(?:continue\s*with\s*meta|log\s*in\s*with\s*meta|log\s*in\s*or\s*create\s*an\s*account|log\s*in\s*or\s*sign\s*up|continue\s*with\s*email|登录或创建账户|使用\s*meta\s*账号登录)/i;

  if (window.__museAndroidBridgeInit) return;
  window.__museAndroidBridgeInit = true;

  let lastApproveAt = 0;
  let lastStatusKey = "";
  let lastQuotaKey = "";
  let coreAuthFailCount = 0;

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 12 || r.height < 12) return false;
    const st = getComputedStyle(el);
    return st.display !== "none" && st.visibility !== "hidden" && Number(st.opacity) > 0.05;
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

  function reportQuotaSafe(obj) {
    try {
      const json = JSON.stringify(obj);
      if (json === lastQuotaKey) return;
      lastQuotaKey = json;
      if (postBridge({ type: "quota", quotaJson: json })) return;
      if (window.MuseAndroid && typeof window.MuseAndroid.reportQuota === "function") {
        window.MuseAndroid.reportQuota(json);
      }
    } catch (_) {}
  }

  function findApprovalCandidate() {
    const btns = Array.from(document.querySelectorAll('button, [role="button"]')).filter(isVisible);
    const tail = btns.slice(-24);
    const preferAlways = window.__museAutoApprovePreferAlways !== false;
    const allowAll = window.__museAutoApproveAllTools === true;

    for (let i = tail.length - 1; i >= 0; i--) {
      const btn = tail[i];
      const txt = (btn.innerText || btn.textContent || "").trim();
      if (!txt || txt.length > 36) continue;
      const isAlways = ALWAYS_BTN_RE.test(txt);
      const isOnce = ONCE_BTN_RE.test(txt);
      if (!isAlways && !isOnce) continue;

      let container = btn.parentElement;
      let depth = 0;
      let matchedText = "";
      while (container && depth < 7) {
        const cText = (container.innerText || "").trim();
        if (cText.length >= 12 && cText.length <= 4000 && PROMPT_RE.test(cText)) {
          matchedText = cText;
          break;
        }
        container = container.parentElement;
        depth++;
      }
      if (!matchedText) continue;
      if (ACCOUNT_SAFETY_RE.test(matchedText)) continue;
      if (!allowAll && BASE_DANGER_RE.test(matchedText)) continue;

      const siblingBtns = Array.from(container.querySelectorAll('button, [role="button"]')).filter(isVisible);
      const alwaysBtn = siblingBtns.find((b) => ALWAYS_BTN_RE.test((b.innerText || b.textContent || "").trim()));
      const onceBtn = siblingBtns.find((b) => ONCE_BTN_RE.test((b.innerText || b.textContent || "").trim()));
      const chosen = preferAlways ? (alwaysBtn || onceBtn || btn) : (onceBtn || alwaysBtn || btn);
      return { button: chosen, label: (chosen.innerText || chosen.textContent || "").trim() };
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
      if (approval && window.__museAutoApproveEnabled === true && Date.now() - lastApproveAt > 1500) {
        lastApproveAt = Date.now();
        approval.button.click();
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
        reportStatusSafe(authState, botState);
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
  const origFetch = window.fetch;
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
                  });
                }
              }).catch(() => {});
            } catch (_) {}
          }).catch(() => {});
        }
      } catch (_) {}
      return p;
    };
  }

  setInterval(scanPage, 1600);
  setTimeout(scanPage, 600);
})();
