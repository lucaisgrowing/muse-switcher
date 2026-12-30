#!/usr/bin/env node
/**
 * Automated Pre-Commit / Pre-Release Security, Parity & UI Integrity Gate
 * Run via: npm run audit:gate
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const checks = [];

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function assert(cond, msg) {
  if (cond) {
    checks.push(`OK: ${msg}`);
  } else {
    errors.push(`FAIL: ${msg}`);
  }
}

// 1. Version parity across all 4 manifests (+ optional CI tag)
const pkg = JSON.parse(read("package.json"));
const pkgVer = String(pkg.version || "").trim();
const plist = read("macos/Info.plist");
const plistVer = (plist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/) || [])[1]?.trim();
const cargoToml = read("windows/src-tauri/Cargo.toml");
const cargoVer = (cargoToml.match(/^version\s*=\s*"([^"]+)"/m) || [])[1]?.trim();
const tauriConf = JSON.parse(read("windows/src-tauri/tauri.conf.json"));
const tauriVer = String(tauriConf.version || "").trim();

assert(Boolean(pkgVer), `package.json version present (${pkgVer})`);
assert(plistVer === pkgVer, `macos/Info.plist version (${plistVer}) matches package.json (${pkgVer})`);
assert(cargoVer === pkgVer, `windows/src-tauri/Cargo.toml version (${cargoVer}) matches package.json (${pkgVer})`);
assert(tauriVer === pkgVer, `windows/src-tauri/tauri.conf.json version (${tauriVer}) matches package.json (${pkgVer})`);

if (process.env.GITHUB_REF_TYPE === "tag" && process.env.GITHUB_REF_NAME) {
  const tagVer = process.env.GITHUB_REF_NAME.replace(/^v/, "");
  assert(tagVer === pkgVer, `git tag (${tagVer}) matches package.json (${pkgVer})`);
}

// 2. CSS custom properties integrity (every var(--x) used in styles.css must be defined)
function checkCssVars(cssPath) {
  const css = read(cssPath);
  const defined = new Set();
  for (const m of css.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) {
    defined.add(m[1]);
  }
  const missing = new Set();
  for (const m of css.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)\s*[,)]/g)) {
    if (!defined.has(m[1])) missing.add(m[1]);
  }
  assert(
    missing.size === 0,
    `${cssPath}: zero undefined CSS variables${missing.size ? ` (missing: ${[...missing].join(", ")})` : ""}`
  );
}
checkCssVars("src/renderer/styles.css");
checkCssVars("src/mobile/styles.css");

// 3. Static CSS class coverage check for critical renderer & mobile classes
function checkCssClassesPresent(cssPath, requiredClasses) {
  const css = read(cssPath);
  const missing = requiredClasses.filter((cls) => !new RegExp(`\\.${cls}(?![a-zA-Z0-9_-])`).test(css));
  assert(
    missing.length === 0,
    `${cssPath}: critical classes present${missing.length ? ` (missing: ${missing.join(", ")})` : ""}`
  );
}
checkCssClassesPresent("src/renderer/styles.css", [
  "mc-intro-box",
  "mc-guide",
  "mc-status-grid",
  "mc-status-card",
  "mc-preset-grid",
  "usage-toolbar",
  "usage-range-seg",
  "floating-topbar-notice",
  "pulse-badge",
  "warm-ready",
  "pinned",
  "grp-tpl-grid",
  "grp-tpl-card",
  "gm-mermaid-card",
  "gm-code-wrap",
  "msg-quote-ref",
  "msg-att-thumb",
  "composer-quote-chip",
  "composer-att-strip",
  "rounds-picker",
  "share-preview-frame",
  "lightbox-img",
  "danger-btn",
]);
checkCssClassesPresent("src/mobile/styles.css", [
  "space-full-wrap",
  "space-mirror-busy",
  "space-mirror-busy-pill",
  "space-mirror-progress",
]);

// 4. Mobile PWA XSS & iframe bridge invariants
const mobileMain = read("src/mobile/main.ts");
assert(!mobileMain.includes('${transportStatus.hostOnline ? "电脑端在线" : transportStatus.error'), "src/mobile/main.ts: transportStatus.error escaped");
assert(mobileMain.includes("function safeImageDataUrl("), "src/mobile/main.ts: safeImageDataUrl validator present");
assert(mobileMain.includes("function sanitizeSpaceHtml("), "src/mobile/main.ts: sanitizeSpaceHtml sanitizer present");
assert(mobileMain.includes("ev.source !== liveFrame.contentWindow"), "src/mobile/main.ts: postMessage ev.source verified");
assert(mobileMain.includes("data.nonce !== spaceBridgeNonce"), "src/mobile/main.ts: postMessage per-render nonce verified");

// 5. Shared crypto PBKDF2 upper bound
const sharedCrypto = read("src/shared/crypto-sync.ts");
assert(sharedCrypto.includes("1_000_000") && sharedCrypto.includes("Number.isInteger"), "src/shared/crypto-sync.ts: PBKDF2 iterations bounded");

// 6. Relay worker syntax & protocol invariants
const workerJs = read("relay-worker/src/worker.js");
assert(workerJs.includes("version: 2") && workerJs.includes("authHeader: true"), "relay-worker: advertises v2 authHeader capability on /health");
assert(workerJs.includes('"Sec-WebSocket-Protocol": selectedProto'), "relay-worker: echoes Sec-WebSocket-Protocol on 101");
assert(workerJs.includes("MAX_CLIENTS_PER_ROOM"), "relay-worker: enforces client connection cap");
assert(workerJs.includes("message.byteLength"), "relay-worker: checks binary size before TextDecoder");
try {
  execFileSync(process.execPath, ["--check", path.join(ROOT, "relay-worker/src/worker.js")], { stdio: "pipe" });
  checks.push("OK: relay-worker/src/worker.js passes node --check");
} catch (err) {
  errors.push(`FAIL: relay-worker/src/worker.js syntax error: ${err.message}`);
}

// 7. macOS Swift security & reliability invariants
const macApp = read("macos/Sources/AppController.swift");
assert(macApp.includes("func isBundledUiUrl("), "macOS AppController: bundled ui/ origin check present");
assert(macApp.includes("decidePolicyFor navigationAction"), "macOS AppController: uiWebView navigation guard present");
assert(macApp.includes("isSafeExternalHttpUrl("), "macOS AppController: http/https scheme check on NSWorkspace.open");
assert(
  (macApp.match(/relayService\?\.stop\(\)/g) || []).length === 1,
  "macOS AppController: relayService?.stop() only called in applicationWillTerminate (not download handlers)"
);
assert(
  (macApp.match(/UUID\(uuidString:/g) || []).length === 1,
  "macOS AppController: all DataStore lookups go through deterministicDataStoreUUID"
);
const macExt = read("macos/Sources/ExternalTransport.swift");
assert(macExt.includes("getaddrinfo(") && macExt.includes("isForbiddenSockaddr("), "macOS ExternalTransport: webhook DNS + IP SSRF guard present");
const macProxy = read("macos/Sources/MuseCodeProxy.swift");
assert(macProxy.includes("addingReportingOverflow") && macProxy.includes("isAllowedLoopbackHost"), "macOS MuseCodeProxy: chunked overflow & DNS rebinding guards present");
const macRelay = read("macos/Sources/RelayService.swift");
assert(macRelay.includes("Bearer \\(hostToken)") && macRelay.includes("probeRelayWorkerSupportsHeaderAuth"), "macOS RelayService: prefers Bearer header auth with explicit v1 Worker version probe");
assert(macRelay.includes("seenE2eeReplayKeys") && macRelay.includes("maxRelayBodyBytes"), "macOS RelayService: E2EE replay guard & body cap present");
const macUpdater = read("macos/Sources/Updater.swift");
assert(macUpdater.includes("/lucaisgrowing/muse-switcher/releases/download/") && macUpdater.includes("--proto-redir"), "macOS Updater: repo path & curl https-only redirect guard present");

// 8. Windows Rust security & reliability invariants
const winLib = read("windows/src-tauri/src/lib.rs");
assert(!winLib.includes("block_on("), "Windows lib.rs: no main-thread block_on deadlock");
const winMgr = read("windows/src-tauri/src/manager.rs");
assert(winMgr.includes("fn is_safe_account_id(") && winMgr.includes("fn safe_profile_dir("), "Windows manager.rs: account profile path traversal guard present");
assert(winMgr.includes("fn remap_group_chat_account_ids("), "Windows manager.rs: backup import migrates group chat account references");
assert(winMgr.includes("fn is_safe_external_http_url("), "Windows manager.rs: openExternalUrl http/https scheme guard present");
const winRelay = read("windows/src-tauri/src/relay.rs");
assert(winRelay.includes("Bearer {host_token}") && winRelay.includes("probe_relay_worker_supports_header_auth"), "Windows relay.rs: prefers Bearer header auth with explicit v1 Worker version probe");
assert(winRelay.includes("seen_replay_keys") && winRelay.includes("diag{:08x}"), "Windows relay.rs: E2EE replay guard & zero-padded diag_room present");
const winProxy = read("windows/src-tauri/src/muse_code_proxy.rs");
assert(winProxy.includes("is_allowed_loopback_host") && winProxy.includes("MAX_PROXY_RESPONSE_BYTES"), "Windows muse_code_proxy.rs: loopback host & response cap present");
const winProxyRelay = read("windows/src-tauri/src/proxy_relay.rs");
assert(winProxyRelay.includes("is_http_connect_200") && winProxyRelay.includes("impl Drop for ProxyRelay"), "Windows proxy_relay.rs: strict CONNECT status & Drop cleanup present");
const winUpdater = read("windows/src-tauri/src/updater.rs");
assert(winUpdater.includes("/lucaisgrowing/muse-switcher/releases/download/") && winUpdater.includes("is_trusted_updater_hop"), "Windows updater.rs: repo path & per-hop redirect allowlist present");
const winGroup = read("windows/src-tauri/src/group_engine.rs");
assert(winGroup.includes("kill_on_drop(true)") && winGroup.includes("parsed.set_host("), "Windows group_engine.rs: CLI kill_on_drop & trailing-dot DNS pin normalization present");
const winScripts = read("windows/src-tauri/src/muse_scripts.rs");
assert(!winScripts.includes('.replace("__ADAPTER__", &a_json)\n    .replace("__JOB_ID__"'), "Windows muse_scripts.rs: single JSON payload substitution (no chained replace injection)");

// 9. v1.9.0 Group Chat parity & security invariants
const mermaidLite = read("src/renderer/mermaid-lite.ts").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
assert(!mermaidLite.includes("foreignObject"), "mermaid-lite.ts: zero <foreignObject> in code (Canvas PNG safe)");
assert(macApp.includes("stopGroupGeneration") && macApp.includes("saveGroupShareImage") && macApp.includes("runCommanderPipeline"), "macOS AppController: v1.9.0 commander/stop/share IPCs present");
assert(winMgr.includes("stopGroupGeneration") && winMgr.includes("saveGroupShareImage") && winMgr.includes("run_commander_pipeline"), "Windows manager.rs: v1.9.0 commander/stop/share IPCs present");
assert(macApp.includes("groupRunGen") && winMgr.includes("group_cancel_flags"), "Both platforms track group generation cancellation cleanly");

// 10. v1.9.1 Shared Relay Vault & Auto-Handoff security invariants
const macVault = read("macos/Sources/RelayVaultService.swift");
assert(
  macVault.includes("resolveSafeLocalVaultRoot") &&
    macVault.includes("isSafeVaultFileName") &&
    macVault.includes("O_NOFOLLOW") &&
    macVault.includes("resolvingSymlinksInPath"),
  "macOS RelayVaultService: O_NOFOLLOW symlink-safe IO, canonical containment & filename guard present"
);
assert(
  macVault.includes("https://www.googleapis.com/drive/v3/files") &&
    macVault.includes("NoRedirectRelayVaultDelegate") &&
    macVault.includes("isValidDriveId") &&
    macVault.includes("redactToken"),
  "macOS RelayVaultService: Google Drive host pinned, ID validated, redirects disabled & tokens redacted"
);
assert(
  macVault.includes("autoRelayCooldownMs") &&
    macApp.includes("relayVaultInFlight") &&
    macApp.includes("relayVaultLatchedAccounts"),
  "macOS RelayVault: anti-loop cooldown, hysteresis latch & in-flight reentrancy guard present"
);
const winVault = read("windows/src-tauri/src/relay_vault.rs");
assert(
  winVault.includes("resolve_safe_local_vault_root") &&
    winVault.includes("is_safe_vault_file_name") &&
    winVault.includes("Prefix::Disk") &&
    winVault.includes("is_symlink_path"),
  "Windows relay_vault.rs: disk-only UNC block, symlink rejection & filename guard present"
);
assert(
  winVault.includes("https://www.googleapis.com/drive/v3/files") &&
    winVault.includes("Policy::none()") &&
    winVault.includes("is_valid_drive_id") &&
    winVault.includes("to_ascii_lowercase"),
  "Windows relay_vault.rs: Google Drive pinned, ID validated, redirects disabled & UTF-8-safe XML parser present"
);
assert(
  winVault.includes("AUTO_RELAY_COOLDOWN_MS") &&
    winMgr.includes("relay_vault_sem") &&
    winMgr.includes("relay_vault_latched_accounts"),
  "Windows relay_vault: anti-loop cooldown, hysteresis latch & RAII semaphore guard present"
);

// 11. Anti-false-logout invariants (never auto-hit /api/logout or invalidate on transient 403 / arbitrary /api/* 401)
assert(
  !macApp.includes("https://muse.ai/api/logout"),
  "macOS AppController: must never auto-navigate to /api/logout on heuristic staleSession"
);
const macScripts = read("macos/Sources/MuseScripts.swift");
assert(
  !macScripts.includes("markAuthInvalid('muse_sub_auth')") &&
    !macScripts.includes("markAuthInvalid('http_401')") &&
    macScripts.includes("authCheck.failCount >= 2") &&
    !winScripts.includes("markAuthInvalid('muse_sub_auth')") &&
    !winScripts.includes("markAuthInvalid('http_401')") &&
    winScripts.includes("authCheck.failCount >= 2"),
  "Both platforms: require >=2 core-auth 401 failures and never invalidate on quota action or arbitrary /api/* errors"
);

// 12. Release version sync across all platforms and official website
{
  const pkgVersion = JSON.parse(read("package.json")).version;
  const tauriConfRaw = read("windows/src-tauri/tauri.conf.json");
  const cargoTomlRaw = read("windows/src-tauri/Cargo.toml");
  const androidGradleRaw = read("android/app/build.gradle.kts");
  const docsEn = read("docs/index.html");
  const docsZh = read("docs/zh.html");
  const docsV2En = read("docs/v2/index.html");
  const docsV2Zh = read("docs/v2/zh.html");
  const nsisHooksRaw = read("windows/src-tauri/nsis/hooks.nsh");
  assert(
    !/taskkill[^\n]*\/T\b/i.test(nsisHooksRaw),
    "windows/src-tauri/nsis/hooks.nsh must NOT pass /T to taskkill (would kill child NSIS installer during in-app auto-update)"
  );

  assert(
    tauriConfRaw.includes(`"version": "${pkgVersion}"`) &&
      cargoTomlRaw.includes(`version = "${pkgVersion}"`) &&
      (androidGradleRaw.includes(`versionName = "${pkgVersion}"`) ||
        androidGradleRaw.includes("versionName = appVersionName")),
    `Platform manifests match package.json version (${pkgVersion})`
  );
  assert(
    docsEn.includes(`v${pkgVersion}`) &&
      docsEn.includes(`Muse-Switcher-${pkgVersion}-macOS-arm64.dmg`) &&
      docsEn.includes(`Muse-Switcher-${pkgVersion}-Windows-x64-setup.exe`) &&
      docsEn.includes(`Muse-Switcher-${pkgVersion}-Android.apk`) &&
      docsZh.includes(`v${pkgVersion}`) &&
      docsZh.includes(`Muse-Switcher-${pkgVersion}-macOS-arm64.dmg`) &&
      docsZh.includes(`Muse-Switcher-${pkgVersion}-Windows-x64-setup.exe`) &&
      docsZh.includes(`Muse-Switcher-${pkgVersion}-Android.apk`) &&
      docsV2En.includes(`v${pkgVersion}`) &&
      docsV2Zh.includes(`v${pkgVersion}`),
    `Official website (docs/index.html, docs/zh.html, docs/v2/*) synced to v${pkgVersion}`
  );
}

console.log(`[audit:gate] ${checks.length} passed, ${errors.length} failed.`);
if (errors.length > 0) {
  for (const e of errors) console.error("  " + e);
  process.exit(1);
}
