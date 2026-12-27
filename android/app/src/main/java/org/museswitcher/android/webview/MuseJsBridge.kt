package org.museswitcher.android.webview

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.museswitcher.android.data.MuseJson
import org.museswitcher.android.data.QuotaInfo
import java.lang.ref.WeakReference

/**
 * Origin-restricted JS bridge for muse.ai pages.
 * Prefers AndroidX `WebViewCompat.addWebMessageListener` (enforcing main-frame + HTTPS muse.ai origin
 * inside Chromium before delivering messages), with a safe Uri-checked fallback for legacy WebViews.
 */
class MuseJsBridge(
    private val accountId: String,
    webView: WebView,
    private val onStatusUpdate: (accountId: String, authState: String, botState: String) -> Unit,
    private val onQuotaUpdate: (accountId: String, quota: QuotaInfo) -> Unit,
    private val onAutoApproved: (accountId: String, buttonLabel: String) -> Unit,
    private val onDownloadChunk: (transferId: String, base64Chunk: String) -> Unit = { _, _ -> },
    private val onDownloadEnd: (transferId: String, fileName: String?, mimeType: String?) -> Unit = { _, _, _ -> },
    private val onDownloadError: (transferId: String, message: String?) -> Unit = { _, _ -> },
    private val onDownloadRequest: (url: String, fileName: String?, mimeType: String?) -> Unit = { _, _, _ -> },
) {
    companion object {
        const val WEB_MESSAGE_OBJ = "MuseAndroidBridge"
        const val LEGACY_JS_OBJ = "MuseAndroid"
        private val ALLOWED_ORIGINS = setOf("https://muse.ai", "https://*.muse.ai")
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val webViewRef = WeakReference(webView)

    fun attachTo(wv: WebView) {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(
                wv,
                WEB_MESSAGE_OBJ,
                ALLOWED_ORIGINS,
            ) { _, message, sourceOrigin, isMainFrame, _ ->
                if (!isMainFrame) return@addWebMessageListener
                val originHost = sourceOrigin.host?.lowercase() ?: ""
                if (sourceOrigin.scheme != "https" || (originHost != "muse.ai" && !originHost.endsWith(".muse.ai"))) {
                    return@addWebMessageListener
                }
                val raw = message.data ?: return@addWebMessageListener
                if (raw.length > 700_000) return@addWebMessageListener
                handleMessageJson(raw)
            }
        } else {
            wv.addJavascriptInterface(this, LEGACY_JS_OBJ)
        }
    }

    private fun handleMessageJson(raw: String) {
        try {
            val obj = MuseJson.parseToJsonElement(raw).jsonObject
            when (obj["type"]?.jsonPrimitive?.content) {
                "status" -> {
                    val auth = normalizeAuth(obj["authState"]?.jsonPrimitive?.content ?: "")
                    val bot = normalizeBot(obj["botState"]?.jsonPrimitive?.content ?: "")
                    mainHandler.post { onStatusUpdate(accountId, auth, bot) }
                }
                "quota" -> {
                    val qJson = obj["quotaJson"]?.jsonPrimitive?.content ?: return
                    if (qJson.length > 4096) return
                    val parsed = MuseJson.decodeFromString(QuotaInfo.serializer(), qJson)
                    mainHandler.post { onQuotaUpdate(accountId, parsed) }
                }
                "autoApproved" -> {
                    val clean = (obj["label"]?.jsonPrimitive?.content ?: "").trim().take(48)
                    if (clean.isNotEmpty()) {
                        mainHandler.post { onAutoApproved(accountId, clean) }
                    }
                }
                "download_chunk" -> {
                    val transferId = obj["transferId"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                    val chunk = obj["chunk"]?.jsonPrimitive?.contentOrNull.orEmpty()
                    if (transferId.isNotEmpty() && chunk.isNotEmpty()) {
                        onDownloadChunk(transferId, chunk)
                    }
                }
                "download_end" -> {
                    val transferId = obj["transferId"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                    val fileName = obj["fileName"]?.jsonPrimitive?.contentOrNull
                    val mimeType = obj["mimeType"]?.jsonPrimitive?.contentOrNull
                    if (transferId.isNotEmpty()) {
                        onDownloadEnd(transferId, fileName, mimeType)
                    }
                }
                "download_error" -> {
                    val transferId = obj["transferId"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                    val msg = obj["message"]?.jsonPrimitive?.contentOrNull
                    if (transferId.isNotEmpty()) {
                        onDownloadError(transferId, msg)
                    }
                }
                "download_request" -> {
                    val url = obj["url"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                    val fileName = obj["fileName"]?.jsonPrimitive?.contentOrNull?.trim()?.take(160)
                    val mimeType = obj["mimeType"]?.jsonPrimitive?.contentOrNull?.trim()?.take(120)
                    if (url.startsWith("blob:") || url.startsWith("data:") || url.startsWith("https://")) {
                        mainHandler.post { onDownloadRequest(url, fileName, mimeType) }
                    }
                }
            }
        } catch (_: Exception) {
            return
        }
    }

    private fun normalizeAuth(authState: String): String = when (authState) {
        "authenticated", "ok" -> "authenticated"
        "logged_out" -> "logged_out"
        else -> "unknown"
    }

    private fun normalizeBot(botState: String): String = when (botState) {
        "working", "needs_auth", "idle" -> botState
        else -> "idle"
    }

    private fun runIfMuseOrigin(block: () -> Unit) {
        mainHandler.post {
            val wv = webViewRef.get() ?: return@post
            val currentUrl = wv.url ?: return@post
            val uri = try {
                Uri.parse(currentUrl)
            } catch (_: Exception) {
                return@post
            }
            val host = uri.host?.lowercase() ?: ""
            if (uri.scheme == "https" && (host == "muse.ai" || host.endsWith(".muse.ai"))) {
                block()
            }
        }
    }

    @JavascriptInterface
    fun reportStatus(authState: String, botState: String) {
        val cleanAuth = normalizeAuth(authState)
        val cleanBot = normalizeBot(botState)
        runIfMuseOrigin { onStatusUpdate(accountId, cleanAuth, cleanBot) }
    }

    @JavascriptInterface
    fun reportQuota(rawJson: String) {
        if (rawJson.length > 4096) return
        val parsed = try {
            MuseJson.decodeFromString(QuotaInfo.serializer(), rawJson)
        } catch (_: Exception) {
            return
        }
        runIfMuseOrigin { onQuotaUpdate(accountId, parsed) }
    }

    @JavascriptInterface
    fun reportAutoApproved(label: String) {
        val clean = label.trim().take(48)
        if (clean.isEmpty()) return
        runIfMuseOrigin { onAutoApproved(accountId, clean) }
    }

    @JavascriptInterface
    fun reportDownloadChunk(transferId: String, base64Chunk: String) {
        if (transferId.isBlank() || base64Chunk.isBlank() || base64Chunk.length > 680_000) return
        runIfMuseOrigin { onDownloadChunk(transferId, base64Chunk) }
    }

    @JavascriptInterface
    fun reportDownloadEnd(transferId: String, fileName: String?, mimeType: String?) {
        if (transferId.isBlank()) return
        runIfMuseOrigin { onDownloadEnd(transferId, fileName, mimeType) }
    }

    @JavascriptInterface
    fun reportDownloadError(transferId: String, message: String?) {
        if (transferId.isBlank()) return
        runIfMuseOrigin { onDownloadError(transferId, message) }
    }

    @JavascriptInterface
    fun reportDownloadRequest(url: String, fileName: String?, mimeType: String?) {
        val cleanUrl = url.trim()
        if (!cleanUrl.startsWith("blob:") && !cleanUrl.startsWith("data:") && !cleanUrl.startsWith("https://")) return
        runIfMuseOrigin {
            onDownloadRequest(cleanUrl, fileName?.trim()?.take(160), mimeType?.trim()?.take(120))
        }
    }
}
