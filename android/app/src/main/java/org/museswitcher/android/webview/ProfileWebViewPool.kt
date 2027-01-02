package org.museswitcher.android.webview

import android.annotation.SuppressLint
import android.app.Dialog
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.webkit.Profile
import androidx.webkit.ProfileStore
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonPrimitive
import org.museswitcher.android.data.AccountRecord
import org.museswitcher.android.data.AppSettings
import org.museswitcher.android.data.CookieParser
import org.museswitcher.android.data.CookieSpec
import org.museswitcher.android.data.MuseJson
import org.museswitcher.android.data.QuotaInfo
import org.museswitcher.android.net.AccountProxyManager
import org.museswitcher.android.ui.AppLang
import org.museswitcher.android.ui.UiLocale

/**
 * Manages isolated multi-account WebViews backed by AndroidX WebKit `ProfileStore`,
 * with an LRU hot-swap pool so switching between active accounts is instantaneous.
 */
class ProfileWebViewPool(
    private val context: Context,
    private val getLatestAccount: (String) -> AccountRecord? = { null },
    private val onFileChooserRequest: (
        callback: ValueCallback<Array<Uri>>,
        params: WebChromeClient.FileChooserParams,
    ) -> Unit,
    private val onAudioPermissionRequest: (request: PermissionRequest) -> Unit = { it.deny() },
    private val onAudioPermissionCanceled: (request: PermissionRequest) -> Unit = {},
    private val onStatusUpdate: (accountId: String, authState: String, botState: String) -> Unit,
    private val onQuotaUpdate: (accountId: String, quota: QuotaInfo) -> Unit,
    private val onAutoApproved: (accountId: String, label: String) -> Unit,
    private val onPageProgress: (accountId: String, progress: Int) -> Unit,
    private val onDownloadProgress: (DownloadProgressState?) -> Unit = {},
    private val onToast: (String) -> Unit,
) {
    companion object {
        const val MUSE_HOME_URL = "https://muse.ai/"
        private const val DESKTOP_CHROME_UA =
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36"
        private const val QUOTA_PROBE_INTERVAL_MS = 5 * 60_000L
        private const val QUOTA_PROBE_MIN_GAP_MS = 2 * 60_000L
    }

    val isMultiProfileSupported: Boolean =
        WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)

    private val proxyManager = AccountProxyManager()
    private val downloadHelper = MediaDownloadHelper(context, proxyManager, onDownloadProgress)

    private fun uiLocale(): UiLocale = AppLang.resolve(currentSettings.language)

    val systemWebViewVersion: String
        get() = WebViewCompat.getCurrentWebViewPackage(context)?.versionName
            ?: AppLang.tr(uiLocale(), "未知", "Unknown", "알 수 없음", "Неизвестно")

    // Fallback cookie vault when system WebView < 119 lacks native MULTI_PROFILE
    private val fallbackCookiesByAccount = HashMap<String, List<CookieSpec>>()
    private val activePopupDialogs = LinkedHashSet<Dialog>()
    private val recentDownloadUrls = HashMap<String, Long>()
    private var switchGeneration = 0L
    private val mainHandler = Handler(Looper.getMainLooper())
    private var injectGeneration = 0L

    private val hostContainer = FrameLayout(context).apply {
        layoutParams = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        )
    }

    // LinkedHashMap in access-order gives clean LRU eviction
    private val warmViews = LinkedHashMap<String, WebView>(8, 0.75f, true)
    private var activeAccountId: String? = null
    private var currentSettings: AppSettings = AppSettings()
    private val bridgeScript: String by lazy {
        context.assets.open("muse_bridge.js").bufferedReader().use { it.readText() }
    }
    private val quotaProbeScript: String by lazy {
        context.assets.open("muse_quota_probe.js").bufferedReader().use { it.readText() }
    }
    private val lastQuotaProbeAt = HashMap<String, Long>()
    private var quotaTimerRunning = false
    private val quotaTicker = object : Runnable {
        override fun run() {
            probeAllWarmQuota(force = false)
            mainHandler.postDelayed(this, QUOTA_PROBE_INTERVAL_MS)
        }
    }

    fun containerView(): FrameLayout = hostContainer

    fun updateSettings(settings: AppSettings) {
        val uaChanged = currentSettings.desktopUserAgent != settings.desktopUserAgent
        val darkChanged = currentSettings.darkMode != settings.darkMode
        currentSettings = settings
        val dark = isDarkModeEnabled()
        hostContainer.setBackgroundColor(if (dark) Color.parseColor("#141518") else Color.parseColor("#FAF8F4"))
        for ((_, wv) in warmViews) {
            pushAutoApproveFlags(wv)
            if (darkChanged) {
                applyDarkMode(wv, dark)
            }
            if (uaChanged) {
                applyUserAgent(wv, settings.desktopUserAgent)
                wv.reload()
            }
        }
        evictExcessWarmViews()
    }

    private fun isDarkModeEnabled(): Boolean = when (currentSettings.darkMode) {
        "dark" -> true
        "light" -> false
        else -> (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    }

    @Suppress("DEPRECATION")
    private fun applyDarkMode(wv: WebView, dark: Boolean) {
        wv.setBackgroundColor(if (dark) Color.parseColor("#141518") else Color.parseColor("#FAF8F4"))
        runCatching {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
                WebSettingsCompat.setAlgorithmicDarkeningAllowed(wv.settings, dark)
            } else if (WebViewFeature.isFeatureSupported(WebViewFeature.FORCE_DARK)) {
                WebSettingsCompat.setForceDark(
                    wv.settings,
                    if (dark) WebSettingsCompat.FORCE_DARK_ON else WebSettingsCompat.FORCE_DARK_OFF,
                )
            }
        }
        wv.evaluateJavascript(
            "window.__museDarkModeEnabled = $dark; if (typeof window.__museApplyDarkTheme === 'function') { window.__museApplyDarkTheme($dark); }",
            null,
        )
    }

    fun showAccount(account: AccountRecord, reloadIfExisting: Boolean = false) {
        val prevId = activeAccountId
        if (prevId != account.id) {
            ++injectGeneration
        }
        if (!isMultiProfileSupported && prevId != account.id) {
            // Snapshot previous account's cookies (if any) and swap global CookieManager asynchronously
            // INSIDE removeAllCookies callback (also handles prevId == null on fresh import/delete).
            if (prevId != null) {
                val prevStub = AccountRecord(id = prevId, alias = "")
                fallbackCookiesByAccount[prevId] = exportCookiesFromProfile(prevStub)
                destroyWebView(prevId)
            }
            destroyWebView(account.id)
            activeAccountId = account.id
            val gen = ++switchGeneration
            val cm = CookieManager.getInstance()
            WebStorage.getInstance().deleteAllData()
            cm.removeAllCookies {
                if (gen != switchGeneration || activeAccountId != account.id) return@removeAllCookies
                val saved = fallbackCookiesByAccount[account.id].orEmpty()
                for (c in saved) {
                    val (url, header) = CookieParser.toSetCookiePair(c) ?: continue
                    cm.setCookie(url, header)
                }
                cm.flush()
                proxyManager.applyProxy(account.proxyUrl, uiLocale()) { ok, warning ->
                    if (!warning.isNullOrBlank()) onToast(warning)
                    if (!ok && !account.proxyUrl.isNullOrBlank()) return@applyProxy
                    if (gen != switchGeneration || activeAccountId != account.id) return@applyProxy
                    mountAndShowAccountView(account, reloadIfExisting)
                }
            }
            return
        }

        activeAccountId = account.id
        val gen = ++switchGeneration
        proxyManager.applyProxy(account.proxyUrl, uiLocale()) { ok, warning ->
            if (!warning.isNullOrBlank()) onToast(warning)
            if (!ok && !account.proxyUrl.isNullOrBlank()) return@applyProxy
            if (gen != switchGeneration || activeAccountId != account.id) return@applyProxy
            mountAndShowAccountView(account, reloadIfExisting)
        }
    }

    private fun mountAndShowAccountView(account: AccountRecord, reloadIfExisting: Boolean = false) {
        val existed = warmViews.containsKey(account.id)
        val target = warmViews[account.id] ?: createWebViewForAccount(account).also { wv ->
            warmViews[account.id] = wv
            hostContainer.addView(
                wv,
                FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                ),
            )
            wv.loadUrl(MUSE_HOME_URL)
        }
        if (existed && reloadIfExisting) {
            target.reload()
        }

        for ((id, wv) in warmViews) {
            if (id == account.id) {
                wv.visibility = View.VISIBLE
                wv.onResume()
            } else {
                val bgAcc = getLatestAccount(id)
                // Keep JS timers and layout metrics alive for background accounts actively generating
                // so completion/approval notifications fire; pause immediately once idle.
                if (bgAcc?.botState == "working") {
                    wv.visibility = View.INVISIBLE
                } else {
                    wv.visibility = View.GONE
                    wv.onPause()
                }
            }
        }
        evictExcessWarmViews()
        pushAutoApproveFlags(target)
    }

    fun pauseIfBackgroundIdle(accountId: String) {
        if (accountId == activeAccountId) return
        val wv = warmViews[accountId] ?: return
        wv.visibility = View.GONE
        wv.onPause()
    }

    private fun isMuseOrigin(url: String?): Boolean {
        if (url.isNullOrBlank()) return false
        val uri = try {
            Uri.parse(url)
        } catch (_: Exception) {
            return false
        }
        val host = uri.host?.lowercase() ?: ""
        return uri.scheme == "https" && (host == "muse.ai" || host.endsWith(".muse.ai"))
    }

    /**
     * Extracts recent visible chat messages from the currently active Muse WebView
     * for Cross-Account Continue Handoff (strictly origin-locked to HTTPS muse.ai).
     */
    fun extractActiveTranscript(onResult: (String) -> Unit) {
        val wv = activeWebView()
        if (wv == null || !isMuseOrigin(wv.url)) {
            onResult("")
            return
        }
        wv.evaluateJavascript(
            "(function(){ try { return typeof window.__museExtractTranscript === 'function' ? window.__museExtractTranscript() : ''; } catch(_) { return ''; } })()"
        ) { raw ->
            val decoded = decodeJsStringResult(raw)
            onResult(decoded)
        }
    }

    /**
     * Inserts prompt text into the specified account's Muse composer (switching to it if needed),
     * retrying briefly while a freshly loaded WebView finishes hydrating. Strictly origin-locked to HTTPS muse.ai.
     */
    fun injectTextToAccount(account: AccountRecord, text: String, onDone: (Boolean) -> Unit) {
        if (activeAccountId != account.id) {
            showAccount(account)
        }
        val gen = ++injectGeneration
        val encodedArg = JsonPrimitive(text)
            .toString()
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029")
        val js = "(function(){ try { return typeof window.__museFillComposer === 'function' ? window.__museFillComposer($encodedArg) : false; } catch(_) { return false; } })()"

        fun attempt(remaining: Int) {
            if (gen != injectGeneration) return
            val wv = warmViews[account.id]
            if (wv == null) {
                if (remaining > 0) {
                    mainHandler.postDelayed({ attempt(remaining - 1) }, 450L)
                } else {
                    onDone(false)
                }
                return
            }
            if (!isMuseOrigin(wv.url)) {
                val curUrl = wv.url
                if (remaining > 0 && (curUrl.isNullOrBlank() || curUrl == "about:blank")) {
                    mainHandler.postDelayed({ attempt(remaining - 1) }, 450L)
                } else {
                    onDone(false)
                }
                return
            }
            wv.evaluateJavascript(js) { res ->
                if (gen != injectGeneration) return@evaluateJavascript
                if (res?.trim() == "true") {
                    onDone(true)
                } else if (remaining > 0) {
                    mainHandler.postDelayed({ attempt(remaining - 1) }, 500L)
                } else {
                    onDone(false)
                }
            }
        }

        mainHandler.postDelayed({ attempt(10) }, if (warmViews.containsKey(account.id)) 120L else 850L)
    }

    private fun decodeJsStringResult(raw: String?): String {
        if (raw.isNullOrBlank() || raw == "null") return ""
        return try {
            MuseJson.parseToJsonElement(raw).jsonPrimitive.content
        } catch (_: Exception) {
            raw.trim('"')
        }
    }

    fun reloadActive() {
        activeWebView()?.reload()
    }

    fun goHomeActive() {
        activeWebView()?.loadUrl(MUSE_HOME_URL)
    }

    fun canActiveGoBack(): Boolean = activeWebView()?.canGoBack() == true

    fun goBackActive(): Boolean {
        val wv = activeWebView() ?: return false
        if (wv.canGoBack()) {
            wv.goBack()
            return true
        }
        return false
    }

    fun activeWebView(): WebView? = activeAccountId?.let { warmViews[it] }

    fun importCookiesToProfile(account: AccountRecord, cookies: List<CookieSpec>): Int {
        if (!isMultiProfileSupported) {
            fallbackCookiesByAccount[account.id] = cookies
            if (activeAccountId != account.id) {
                return cookies.count { CookieParser.toSetCookiePair(it) != null }
            }
        }
        val cm = cookieManagerFor(account)
        cm.setAcceptCookie(true)
        var written = 0
        for (c in cookies) {
            val (url, header) = CookieParser.toSetCookiePair(c) ?: continue
            cm.setCookie(url, header)
            written += 1
        }
        cm.flush()
        warmViews[account.id]?.reload()
        return written
    }

    fun exportCookiesFromProfile(account: AccountRecord): List<CookieSpec> {
        if (!isMultiProfileSupported && activeAccountId != account.id) {
            return fallbackCookiesByAccount[account.id].orEmpty()
        }
        val cm = cookieManagerFor(account)
        val dedup = LinkedHashMap<String, CookieSpec>()
        val seenMetaNames = HashSet<String>()
        for (url in CookieParser.EXPORT_URLS) {
            val host = Uri.parse(url).host ?: continue
            val domain = if (host.startsWith("www.")) ".${host.removePrefix("www.")}" else ".$host"
            val header = cm.getCookie(url) ?: continue
            for (spec in CookieParser.fromCookieHeaderForDomain(header, domain)) {
                if (domain == ".meta.com") {
                    seenMetaNames.add(spec.name)
                } else if (domain == ".auth.meta.com" && seenMetaNames.contains(spec.name)) {
                    continue
                }
                dedup["${spec.domain}|${spec.name}"] = spec
            }
        }
        return dedup.values.toList()
    }

    fun clearAccountSession(account: AccountRecord) {
        lastQuotaProbeAt.remove(account.id)
        if (!isMultiProfileSupported) {
            fallbackCookiesByAccount.remove(account.id)
            destroyWebView(account.id)
            if (activeAccountId == account.id) {
                val cm = CookieManager.getInstance()
                WebStorage.getInstance().deleteAllData()
                cm.removeAllCookies {
                    cm.flush()
                    if (activeAccountId == account.id) {
                        mountAndShowAccountView(account)
                    }
                }
            }
            return
        }
        val profile = ProfileStore.getInstance().getOrCreateProfile(account.profileName())
        profile.webStorage.deleteAllData()
        val cm = profile.cookieManager
        cm.removeAllCookies {
            cm.flush()
            destroyWebView(account.id)
            if (activeAccountId == account.id) {
                mountAndShowAccountView(account)
            }
        }
    }

    fun deleteAccountProfile(account: AccountRecord) {
        lastQuotaProbeAt.remove(account.id)
        destroyWebView(account.id)
        val wasActive = activeAccountId == account.id
        if (wasActive) activeAccountId = null
        fallbackCookiesByAccount.remove(account.id)
        if (isMultiProfileSupported) {
            try {
                ProfileStore.getInstance().deleteProfile(account.profileName())
            } catch (_: Exception) {
                // Profile may not exist yet on disk
            }
        } else if (wasActive) {
            val cm = CookieManager.getInstance()
            WebStorage.getInstance().deleteAllData()
            cm.removeAllCookies(null)
            cm.flush()
        }
    }

    fun destroyAll() {
        quotaTimerRunning = false
        injectGeneration += 1
        mainHandler.removeCallbacksAndMessages(null)
        downloadHelper.cancelAll()
        proxyManager.shutdown()
        for (dlg in activePopupDialogs.toList()) {
            try {
                dlg.dismiss()
            } catch (_: Exception) {
            }
        }
        activePopupDialogs.clear()
        val ids = warmViews.keys.toList()
        for (id in ids) destroyWebView(id)
        activeAccountId = null
    }

    private fun cookieManagerFor(account: AccountRecord): CookieManager {
        if (isMultiProfileSupported) {
            val profile: Profile = ProfileStore.getInstance().getOrCreateProfile(account.profileName())
            return profile.cookieManager
        }
        return CookieManager.getInstance()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebViewForAccount(account: AccountRecord): WebView {
        val wv = WebView(context)
        if (isMultiProfileSupported) {
            ProfileStore.getInstance().getOrCreateProfile(account.profileName())
            WebViewCompat.setProfile(wv, account.profileName())
        }

        configureWebViewSettings(wv, currentSettings.desktopUserAgent)

        val cm = cookieManagerFor(account)
        cm.setAcceptCookie(true)
        cm.setAcceptThirdPartyCookies(wv, true)

        MuseJsBridge(
            accountId = account.id,
            webView = wv,
            onStatusUpdate = onStatusUpdate,
            onQuotaUpdate = onQuotaUpdate,
            onAutoApproved = onAutoApproved,
            onDownloadChunk = { transferId, chunk ->
                downloadHelper.appendBlobChunk(transferId, chunk)
            },
            onDownloadEnd = { transferId, fileName, mimeType ->
                downloadHelper.finishBlobTransfer(transferId, fileName, mimeType, uiLocale(), onToast)
            },
            onDownloadError = { transferId, msg ->
                downloadHelper.failBlobTransfer(transferId, msg, uiLocale(), onToast)
            },
            onDownloadRequest = { url, fileName, mimeType ->
                val cd = fileName?.takeIf { it.isNotBlank() }?.let {
                    val safe = MediaDownloadHelper.sanitizeFileName(it)
                    "attachment; filename=\"$safe\""
                }
                enqueueDownload(wv, account, url, wv.settings.userAgentString, cd, mimeType)
            },
        ).attachTo(wv)

        wv.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val req = request ?: return false
                // Never block subframe (iframe) navigations such as embedded Muse Spaces or sandboxed previews
                if (!req.isForMainFrame) {
                    return false
                }
                val uri = req.url ?: return false
                val scheme = uri.scheme?.lowercase() ?: ""
                if (scheme == "http" || scheme == "https" || scheme == "about") {
                    return false
                }
                // Route blob:/data: link navigations directly into MediaDownloadHelper instead of swallowing them
                if (scheme == "blob" || scheme == "data") {
                    val target = view ?: wv
                    enqueueDownload(target, account, uri.toString(), target.settings.userAgentString, null, null)
                    return true
                }
                // Only allow explicit user-gesture mailto: links; block arbitrary intent:// / tel: / custom schemes
                if (req.hasGesture() && scheme == "mailto") {
                    return try {
                        context.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        true
                    } catch (_: Exception) {
                        true
                    }
                }
                return true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                val target = view ?: return
                if (url != null && url.startsWith("https://")) {
                    val host = Uri.parse(url).host?.lowercase() ?: ""
                    if (host == "muse.ai" || host.endsWith(".muse.ai")) {
                        val fresh = getLatestAccount(account.id) ?: account
                        injectTimezoneAndBridge(target, fresh)
                    }
                }
            }
        }

        wv.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                onPageProgress(account.id, newProgress)
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams,
            ): Boolean {
                onFileChooserRequest(filePathCallback, fileChooserParams)
                return true
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                val req = request ?: return
                val origin = req.origin
                val host = origin?.host?.lowercase() ?: ""
                val isMuseOrigin = origin?.scheme == "https" && (host == "muse.ai" || host.endsWith(".muse.ai"))
                val wantsAudio = req.resources?.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) == true
                if (!isMuseOrigin || !wantsAudio) {
                    runCatching { req.deny() }
                    return
                }
                mainHandler.post { onAudioPermissionRequest(req) }
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest?) {
                val req = request ?: return
                mainHandler.post { onAudioPermissionCanceled(req) }
            }

            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?,
            ): Boolean {
                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                val popup = createOAuthPopupWebView(account, view ?: wv)
                transport.webView = popup
                resultMsg.sendToTarget()
                return true
            }
        }

        wv.setDownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
            enqueueDownload(wv, account, url, userAgent, contentDisposition, mimetype)
        }

        return wv
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createOAuthPopupWebView(
        account: AccountRecord,
        hostWebView: WebView,
        depth: Int = 1,
    ): WebView {
        val dialog = Dialog(context, android.R.style.Theme_DeviceDefault_Light_NoActionBar_Fullscreen)
        val popup = WebView(context)
        if (isMultiProfileSupported) {
            ProfileStore.getInstance().getOrCreateProfile(account.profileName())
            WebViewCompat.setProfile(popup, account.profileName())
        }
        configureWebViewSettings(popup, currentSettings.desktopUserAgent)
        val cm = cookieManagerFor(account)
        cm.setAcceptCookie(true)
        cm.setAcceptThirdPartyCookies(popup, true)

        popup.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val req = request ?: return false
                if (!req.isForMainFrame) return false
                val uri = req.url ?: return false
                val host = uri.host?.lowercase() ?: ""
                val path = uri.path?.lowercase() ?: ""
                val isMuseSpaceOrApp = depth == 1 && uri.scheme == "https" &&
                    (host == "muse.ai" || host.endsWith(".muse.ai")) &&
                    !path.startsWith("/login") &&
                    !path.startsWith("/auth") &&
                    !path.startsWith("/oauth") &&
                    !path.startsWith("/api/auth") &&
                    !path.contains("/callback")
                if (isMuseSpaceOrApp) {
                    hostWebView.loadUrl(uri.toString())
                    runCatching { dialog.dismiss() }
                    return true
                }
                return false
            }
        }
        popup.webChromeClient = object : WebChromeClient() {
            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?,
            ): Boolean {
                // Support nested OAuth popups (e.g. Muse -> Figma MCP login -> Google OAuth)
                // while capping depth to prevent runaway popup chains.
                if (depth >= 4) return false
                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                val nested = createOAuthPopupWebView(account, hostWebView, depth + 1)
                transport.webView = nested
                resultMsg.sendToTarget()
                return true
            }

            override fun onCloseWindow(window: WebView?) {
                runCatching { dialog.dismiss() }
            }
        }
        popup.setDownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
            enqueueDownload(hostWebView, account, url, userAgent, contentDisposition, mimetype)
            runCatching { dialog.dismiss() }
        }
        dialog.setContentView(popup)
        activePopupDialogs.add(dialog)
        dialog.setOnDismissListener {
            activePopupDialogs.remove(dialog)
            runCatching { cm.flush() }
            try {
                popup.stopLoading()
                popup.destroy()
            } catch (_: Exception) {
            }
        }
        dialog.show()
        return popup
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebViewSettings(wv: WebView, desktopUa: Boolean) {
        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = false
            loadWithOverviewMode = true
            useWideViewPort = true
            builtInZoomControls = false
            displayZoomControls = false
        }
        applyUserAgent(wv, desktopUa)
        applyDarkMode(wv, isDarkModeEnabled())
    }

    private fun applyUserAgent(wv: WebView, desktopUa: Boolean) {
        if (desktopUa) {
            wv.settings.userAgentString = DESKTOP_CHROME_UA
        } else {
            val defaultUa = WebSettings.getDefaultUserAgent(context)
            // Remove `; wv` token so Meta / Google OAuth does not reject Android WebView sign-in
            wv.settings.userAgentString = defaultUa.replace("; wv)", ")").replace("Version/4.0 ", "")
        }
    }

    private fun injectTimezoneAndBridge(wv: WebView, account: AccountRecord) {
        pushAutoApproveFlags(wv)
        applyDarkMode(wv, isDarkModeEnabled())
        val tz = account.timezone?.trim().orEmpty()
        if (tz.isNotEmpty() && tz.matches(Regex("^[A-Za-z0-9_+\\-/]{1,64}$"))) {
            val tzJs = """
                (function(){
                  try {
                    const orig = Intl.DateTimeFormat.prototype.resolvedOptions;
                    Intl.DateTimeFormat.prototype.resolvedOptions = function() {
                      const r = orig.apply(this, arguments);
                      r.timeZone = "$tz";
                      return r;
                    };
                  } catch(_) {}
                })();
            """.trimIndent()
            wv.evaluateJavascript(tzJs, null)
        }
        wv.evaluateJavascript(bridgeScript, null)
        // Muse only reports usage passively on its own usage page; ask for it actively so
        // the remaining quota stays current (same as the desktop and iOS apps).
        wv.evaluateJavascript(quotaProbeScript, null)
        mainHandler.postDelayed({ probeQuota(account.id, force = false) }, 4_000L)
    }

    /** Refreshes one account's quota through its open page; at most once per 2 minutes unless forced. */
    fun probeQuota(accountId: String, force: Boolean) {
        val wv = warmViews[accountId] ?: return
        val uri = runCatching { Uri.parse(wv.url ?: "") }.getOrNull() ?: return
        val host = uri.host?.lowercase() ?: ""
        if (uri.scheme != "https" || (host != "muse.ai" && !host.endsWith(".muse.ai"))) return
        val now = System.currentTimeMillis()
        if (!force && now - (lastQuotaProbeAt[accountId] ?: 0L) < QUOTA_PROBE_MIN_GAP_MS) return
        lastQuotaProbeAt[accountId] = now
        wv.evaluateJavascript(
            "(function(){ try { if (typeof window.__museProbeQuota === 'function') window.__museProbeQuota(); } catch(_) {} return true; })()",
            null,
        )
    }

    /** Refreshes every open account page, e.g. when the app returns to the foreground. */
    fun probeAllWarmQuota(force: Boolean) {
        warmViews.keys.toList().forEach { probeQuota(it, force) }
    }

    /** Periodic refresh while the app is in the foreground. */
    fun setQuotaTimerEnabled(enabled: Boolean) {
        if (enabled == quotaTimerRunning) return
        quotaTimerRunning = enabled
        mainHandler.removeCallbacks(quotaTicker)
        if (enabled) mainHandler.postDelayed(quotaTicker, QUOTA_PROBE_INTERVAL_MS)
    }

    private fun pushAutoApproveFlags(wv: WebView) {
        val js = """
            window.__museAutoApproveEnabled = ${currentSettings.autoApproveEnabled};
            window.__museAutoApprovePreferAlways = ${currentSettings.autoApprovePreferAlways};
            window.__museAutoApproveAllTools = ${currentSettings.autoApproveAllTools};
        """.trimIndent()
        wv.evaluateJavascript(js, null)
    }

    private fun enqueueDownload(
        wv: WebView,
        account: AccountRecord,
        url: String,
        userAgent: String,
        contentDisposition: String?,
        mimetype: String?,
    ) {
        val now = System.currentTimeMillis()
        recentDownloadUrls.entries.removeAll { now - it.value > 5_000L }
        val prevAt = recentDownloadUrls[url]
        if (prevAt != null && now - prevAt < 2_500L) {
            return
        }
        recentDownloadUrls[url] = now

        val fresh = getLatestAccount(account.id) ?: account
        val locale = uiLocale()
        when {
            url.startsWith("https://") -> {
                val cm = cookieManagerFor(fresh)
                downloadHelper.downloadHttpsUrl(
                    url = url,
                    proxyUrl = fresh.proxyUrl,
                    cookieProvider = { targetUrl -> cm.getCookie(targetUrl) },
                    userAgent = userAgent,
                    contentDisposition = contentDisposition,
                    declaredMime = mimetype,
                    locale = locale,
                    onToast = onToast,
                )
            }
            url.startsWith("blob:") || url.startsWith("data:") -> {
                val pageUri = runCatching { Uri.parse(wv.url ?: "") }.getOrNull()
                val pageHost = pageUri?.host?.lowercase() ?: ""
                if (pageUri?.scheme != "https" || (pageHost != "muse.ai" && !pageHost.endsWith(".muse.ai"))) {
                    onToast(
                        AppLang.tr(
                            locale,
                            "仅支持在 muse.ai 页面内保存媒体文件",
                            "Blob downloads are only supported on muse.ai pages",
                            "muse.ai 페이지에서만 미디어 저장이 지원됩니다",
                            "Сохранение blob-файлов поддерживается только на страницах muse.ai",
                        )
                    )
                    return
                }
                val suggestedName = MediaDownloadHelper.parseFilenameFromContentDisposition(contentDisposition)
                val transferId = downloadHelper.registerBlobTransfer(suggestedName, mimetype, locale, onToast)
                val argsJson = listOf(
                    JsonPrimitive(transferId).toString(),
                    JsonPrimitive(url).toString(),
                    JsonPrimitive(suggestedName ?: "").toString(),
                    JsonPrimitive(mimetype ?: "").toString(),
                ).joinToString(", ")
                val js = """
                    (function(){
                      if (typeof window.__museExportBlobDownload === "function") {
                        window.__museExportBlobDownload($argsJson);
                      } else if (window.MuseAndroidBridge && typeof window.MuseAndroidBridge.postMessage === "function") {
                        window.MuseAndroidBridge.postMessage(JSON.stringify({ type: "download_error", transferId: ${JsonPrimitive(transferId)}, message: "Page bridge not ready, please retry" }));
                      } else if (window.MuseAndroid && typeof window.MuseAndroid.reportDownloadError === "function") {
                        window.MuseAndroid.reportDownloadError(${JsonPrimitive(transferId)}, "Page bridge not ready, please retry");
                      }
                    })();
                """.trimIndent()
                wv.evaluateJavascript(js, null)
            }
            else -> {
                onToast(
                    AppLang.tr(
                        locale,
                        "不支持下载该链接类型",
                        "Unsupported download link scheme",
                        "지원되지 않는 다운로드 링크 형식입니다",
                        "Неподдерживаемый тип ссылки для скачивания",
                    )
                )
            }
        }
    }

    private fun evictExcessWarmViews() {
        val limit = currentSettings.maxWarmWebViews.coerceIn(1, 8)
        while (warmViews.size > limit) {
            val victimId = warmViews.keys.firstOrNull { it != activeAccountId } ?: break
            destroyWebView(victimId)
        }
    }

    private fun destroyWebView(accountId: String) {
        val wv = warmViews.remove(accountId) ?: return
        try {
            wv.onPause()
            wv.stopLoading()
            hostContainer.removeView(wv)
            if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                WebViewCompat.removeWebMessageListener(wv, MuseJsBridge.WEB_MESSAGE_OBJ)
            } else {
                wv.removeJavascriptInterface(MuseJsBridge.LEGACY_JS_OBJ)
            }
            wv.destroy()
        } catch (_: Exception) {
        }
    }
}
