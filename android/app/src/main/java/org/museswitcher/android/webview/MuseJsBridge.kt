package org.museswitcher.android.webview

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.museswitcher.android.data.MuseJson
import org.museswitcher.android.data.QuotaInfo
import java.lang.ref.WeakReference
import java.net.URI

/**
 * Origin-checked JS bridge bound as `window.MuseAndroid` inside each account's WebView.
 * Rejects any callback whose WebView URL is not an HTTPS muse.ai origin.
 */
class MuseJsBridge(
    private val accountId: String,
    webView: WebView,
    private val onStatusUpdate: (accountId: String, authState: String, botState: String) -> Unit,
    private val onQuotaUpdate: (accountId: String, quota: QuotaInfo) -> Unit,
    private val onAutoApproved: (accountId: String, buttonLabel: String) -> Unit,
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val webViewRef = WeakReference(webView)

    private fun runIfMuseOrigin(block: () -> Unit) {
        mainHandler.post {
            val wv = webViewRef.get() ?: return@post
            val currentUrl = wv.url ?: return@post
            val host = try {
                URI(currentUrl).host?.lowercase() ?: ""
            } catch (_: Exception) {
                ""
            }
            if (currentUrl.startsWith("https://") && (host == "muse.ai" || host.endsWith(".muse.ai"))) {
                block()
            }
        }
    }

    @JavascriptInterface
    fun reportStatus(authState: String, botState: String) {
        val cleanAuth = when (authState) {
            "ok", "logged_out" -> authState
            else -> "unknown"
        }
        val cleanBot = when (botState) {
            "working", "needs_auth", "idle" -> botState
            else -> "idle"
        }
        runIfMuseOrigin {
            onStatusUpdate(accountId, cleanAuth, cleanBot)
        }
    }

    @JavascriptInterface
    fun reportQuota(rawJson: String) {
        if (rawJson.length > 4096) return
        val parsed = try {
            MuseJson.decodeFromString(QuotaInfo.serializer(), rawJson)
        } catch (_: Exception) {
            return
        }
        runIfMuseOrigin {
            onQuotaUpdate(accountId, parsed)
        }
    }

    @JavascriptInterface
    fun reportAutoApproved(label: String) {
        val clean = label.trim().take(48)
        if (clean.isEmpty()) return
        runIfMuseOrigin {
            onAutoApproved(accountId, clean)
        }
    }
}
