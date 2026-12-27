package org.museswitcher.android.net

import org.museswitcher.android.ui.AppLang
import org.museswitcher.android.ui.UiLocale
import android.os.Handler
import android.os.Looper
import android.util.Base64
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewFeature
import okhttp3.Credentials
import okhttp3.OkHttpClient
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

data class ParsedProxySpec(
    val scheme: String, // "http" | "https" | "socks5"
    val host: String,
    val port: Int,
    val username: String? = null,
    val password: String? = null,
    val normalizedUrl: String,
) {
    val hasAuth: Boolean get() = !username.isNullOrEmpty() || !password.isNullOrEmpty()
}

/**
 * Manages per-account proxy overrides on Android WebView via AndroidX ProxyController.
 *
 * Because Android WebView's ProxyController is process-wide, switching accounts updates the
 * active proxy rule before mounting the target WebView. For proxies with username/password
 * authentication (unsupported directly by ProxyConfig), a lightweight 127.0.0.1 loopback
 * HTTP/CONNECT relay bridges to the authenticated HTTP or SOCKS5 upstream.
 */
class AccountProxyManager {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val mainExecutor = Executor { r ->
        if (Looper.myLooper() == Looper.getMainLooper()) r.run() else mainHandler.post(r)
    }

    private var appliedKey: String? = null
    private var activeRelay: LocalLoopbackProxyRelay? = null

    @Synchronized
    fun applyProxy(rawProxyUrl: String?, locale: UiLocale = AppLang.resolve("system"), onComplete: (ok: Boolean, warning: String?) -> Unit) {
        val trimmed = rawProxyUrl?.trim().orEmpty()
        if (trimmed == (appliedKey ?: "")) {
            mainExecutor.execute { onComplete(true, null) }
            return
        }

        if (!WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)) {
            appliedKey = trimmed
            val warn = if (trimmed.isNotEmpty()) AppLang.tr(locale, "当前系统 WebView 版本不支持自定义代理", "Current system WebView does not support custom proxies", "현재 시스템 WebView 버전은 사용자 지정 프록시를 지원하지 않습니다", "Текущая версия системного WebView не поддерживает свой прокси") else null
            mainExecutor.execute { onComplete(trimmed.isEmpty(), warn) }
            return
        }

        if (trimmed.isEmpty()) {
            stopRelayLocked()
            appliedKey = ""
            try {
                ProxyController.getInstance().clearProxyOverride(mainExecutor) {
                    onComplete(true, null)
                }
            } catch (e: Exception) {
                appliedKey = null
                onComplete(false, e.message)
            }
            return
        }

        val parsed = try {
            parseProxySpec(trimmed, locale)
        } catch (e: Exception) {
            mainExecutor.execute { onComplete(false, e.message ?: AppLang.tr(locale, "代理地址格式无效", "Invalid proxy address", "프록시 주소 형식이 올바르지 않습니다", "Некорректный адрес прокси")) }
            return
        }

        val effectiveRule = if (parsed.hasAuth || parsed.scheme == "https") {
            try {
                stopRelayLocked()
                val relay = LocalLoopbackProxyRelay(parsed)
                relay.start()
                activeRelay = relay
                "http://127.0.0.1:${relay.localPort}"
            } catch (e: Exception) {
                mainExecutor.execute { onComplete(false, AppLang.tr(locale, "启动本地代理中转失败：${e.message}", "Failed to start local proxy relay: ${e.message}", "로컬 프록시 중계 시작 실패: ${e.message}", "Не удалось запустить локальный ретранслятор прокси: ${e.message}")) }
                return
            }
        } else {
            stopRelayLocked()
            "${parsed.scheme}://${formatHost(parsed.host)}:${parsed.port}"
        }

        appliedKey = trimmed
        try {
            val config = ProxyConfig.Builder()
                .addProxyRule(effectiveRule)
                .addBypassRule("127.0.0.1")
                .addBypassRule("localhost")
                .addBypassRule("<local>")
                .build()
            ProxyController.getInstance().setProxyOverride(config, mainExecutor) {
                onComplete(true, null)
            }
        } catch (e: Exception) {
            appliedKey = null
            stopRelayLocked()
            mainExecutor.execute { onComplete(false, AppLang.tr(locale, "应用代理失败：${e.message}", "Failed to apply proxy: ${e.message}", "프록시 적용 실패: ${e.message}", "Не удалось применить прокси: ${e.message}")) }
        }
    }

    class ScopedOkHttpClient(
        val client: OkHttpClient,
        private val onClose: (() -> Unit)? = null,
    ) : java.io.Closeable {
        override fun close() {
            runCatching { onClose?.invoke() }
        }
    }

    /**
     * Builds a fail-closed OkHttpClient routed through [rawProxyUrl] with redirects disabled
     * (callers handle HTTPS redirects safely to prevent cross-origin cookie leaks).
     * Throws IllegalStateException / IllegalArgumentException if a non-empty proxy cannot be applied.
     */
    @Synchronized
    fun buildDownloadOkHttpClient(rawProxyUrl: String?): ScopedOkHttpClient {
        val builder = OkHttpClient.Builder()
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(120, TimeUnit.SECONDS)
            .writeTimeout(60, TimeUnit.SECONDS)
            .followRedirects(false)
            .followSslRedirects(false)

        val trimmed = rawProxyUrl?.trim().orEmpty()
        if (trimmed.isEmpty()) {
            return ScopedOkHttpClient(builder.build())
        }

        // Reuse the active loopback relay when it matches this account's proxy
        val relay = activeRelay
        if (relay != null && trimmed == (appliedKey ?: "")) {
            builder.proxy(Proxy(Proxy.Type.HTTP, InetSocketAddress("127.0.0.1", relay.localPort)))
            return ScopedOkHttpClient(builder.build())
        }

        val parsed = parseProxySpec(trimmed)
        return when {
            parsed.scheme == "http" -> {
                builder.proxy(Proxy(Proxy.Type.HTTP, InetSocketAddress(parsed.host, parsed.port)))
                if (parsed.hasAuth) {
                    val cred = Credentials.basic(parsed.username.orEmpty(), parsed.password.orEmpty())
                    builder.proxyAuthenticator { _, response ->
                        if (response.request.header("Proxy-Authorization") != null) null
                        else response.request.newBuilder().header("Proxy-Authorization", cred).build()
                    }
                }
                ScopedOkHttpClient(builder.build())
            }
            parsed.scheme == "socks5" && !parsed.hasAuth -> {
                builder.proxy(Proxy(Proxy.Type.SOCKS, InetSocketAddress(parsed.host, parsed.port)))
                ScopedOkHttpClient(builder.build())
            }
            else -> {
                // Authenticated SOCKS5 or HTTPS proxy: spin a scoped loopback relay (fail-closed)
                val scopedRelay = LocalLoopbackProxyRelay(parsed)
                scopedRelay.start()
                builder.proxy(Proxy(Proxy.Type.HTTP, InetSocketAddress("127.0.0.1", scopedRelay.localPort)))
                ScopedOkHttpClient(builder.build()) { scopedRelay.stop() }
            }
        }
    }

    @Synchronized
    fun shutdown() {
        stopRelayLocked()
        appliedKey = null
    }

    private fun stopRelayLocked() {
        activeRelay?.stop()
        activeRelay = null
    }

    companion object {
        fun normalizeProxyInput(raw: String?, locale: UiLocale = AppLang.resolve("system")): String? {
            val trimmed = raw?.trim().orEmpty()
            if (trimmed.isEmpty()) return null
            return parseProxySpec(trimmed, locale).normalizedUrl
        }

        fun maskProxyForDisplay(raw: String?): String {
            val trimmed = raw?.trim().orEmpty()
            if (trimmed.isEmpty()) return ""
            return runCatching {
                val p = parseProxySpec(trimmed)
                "${p.scheme}://${formatHost(p.host)}:${p.port}"
            }.getOrDefault(trimmed.substringAfter("@"))
        }

        fun parseProxySpec(rawInput: String, locale: UiLocale = AppLang.resolve("system")): ParsedProxySpec {
            var s = rawInput.trim()
            if (s.isEmpty()) throw IllegalArgumentException(AppLang.tr(locale, "代理地址为空", "Proxy address is empty", "프록시 주소가 비어 있습니다", "Адрес прокси пуст"))

            // Shorthand support:
            //   host:port:user:pass
            //   user:pass@host:port
            //   host:port
            if (!s.contains("://")) {
                val parts = s.split(":")
                s = if (!s.contains("@") && parts.size == 4 && parts[1].toIntOrNull() in 1..65535) {
                    val u = URLEncoder.encode(parts[2], "UTF-8")
                    val p = URLEncoder.encode(parts[3], "UTF-8")
                    "http://$u:$p@${parts[0]}:${parts[1]}"
                } else {
                    "http://$s"
                }
            }

            val uri = try {
                URI(s)
            } catch (_: Exception) {
                throw IllegalArgumentException(AppLang.tr(locale, "代理 URL 格式无效", "Invalid proxy URL", "프록시 URL 형식이 올바르지 않습니다", "Некорректный URL прокси"))
            }

            val rawScheme = (uri.scheme ?: "").lowercase()
            val scheme = when (rawScheme) {
                "http" -> "http"
                "https" -> "https"
                "socks5", "socks5h", "socks" -> "socks5"
                else -> throw IllegalArgumentException(AppLang.tr(locale, "仅支持 http / https / socks5 代理协议", "Only HTTP / HTTPS / SOCKS5 proxies are supported", "HTTP / HTTPS / SOCKS5 프록시만 지원합니다", "Поддерживаются только прокси HTTP / HTTPS / SOCKS5"))
            }

            val host = uri.host?.trim().orEmpty()
            if (host.isEmpty()) throw IllegalArgumentException(AppLang.tr(locale, "代理地址缺少主机名", "Proxy hostname is missing", "프록시 호스트 이름이 없습니다", "Отсутствует имя хоста прокси"))
            val port = uri.port
            if (port !in 1..65535) throw IllegalArgumentException(AppLang.tr(locale, "代理端口无效（需 1–65535）", "Invalid proxy port (must be 1–65535)", "프록시 포트가 올바르지 않습니다(1~65535)", "Неверный порт прокси (требуется 1–65535)"))

            var username: String? = null
            var password: String? = null
            val rawUserInfo = uri.rawUserInfo
            if (!rawUserInfo.isNullOrEmpty()) {
                val sep = rawUserInfo.indexOf(':')
                if (sep >= 0) {
                    username = URLDecoder.decode(rawUserInfo.substring(0, sep), "UTF-8")
                    password = URLDecoder.decode(rawUserInfo.substring(sep + 1), "UTF-8")
                } else {
                    username = URLDecoder.decode(rawUserInfo, "UTF-8")
                    password = ""
                }
            }

            val authPrefix = if (!username.isNullOrEmpty() || !password.isNullOrEmpty()) {
                val u = URLEncoder.encode(username.orEmpty(), "UTF-8")
                val p = URLEncoder.encode(password.orEmpty(), "UTF-8")
                "$u:$p@"
            } else {
                ""
            }
            val normalizedUrl = "$scheme://$authPrefix${formatHost(host)}:$port"
            return ParsedProxySpec(
                scheme = scheme,
                host = host,
                port = port,
                username = username,
                password = password,
                normalizedUrl = normalizedUrl,
            )
        }

        private fun formatHost(host: String): String {
            return if (host.contains(':') && !host.startsWith("[")) "[$host]" else host
        }
    }
}

/**
 * Lightweight 127.0.0.1 loopback HTTP/CONNECT proxy that authenticates to an upstream
 * HTTP or SOCKS5 proxy on behalf of Android WebView.
 */
private class LocalLoopbackProxyRelay(private val upstream: ParsedProxySpec) {
    private val running = AtomicBoolean(false)
    private var serverSocket: ServerSocket? = null
    private val pool = Executors.newCachedThreadPool()
    private val activeSockets = ConcurrentHashMap.newKeySet<Socket>()

    val localPort: Int
        get() = serverSocket?.localPort ?: 0

    fun start() {
        val srv = ServerSocket(0, 64, InetAddress.getByName("127.0.0.1"))
        serverSocket = srv
        running.set(true)
        pool.execute {
            while (running.get()) {
                val client = try {
                    srv.accept()
                } catch (_: Exception) {
                    break
                }
                activeSockets.add(client)
                pool.execute {
                    try {
                        handleClient(client)
                    } finally {
                        activeSockets.remove(client)
                    }
                }
            }
        }
    }

    fun stop() {
        running.set(false)
        try { serverSocket?.close() } catch (_: Exception) {}
        serverSocket = null
        for (sock in activeSockets.toList()) {
            runCatching { sock.close() }
        }
        activeSockets.clear()
        pool.shutdownNow()
    }

    private fun handleClient(client: Socket) {
        client.use { c ->
            c.soTimeout = 30_000
            val cIn = BufferedInputStream(c.getInputStream())
            val cOut = c.getOutputStream()
            val headerBytes = readHttpHeaders(cIn) ?: return
            val headerText = String(headerBytes, Charsets.ISO_8859_1)
            val lines = headerText.split("\r\n")
            val requestLine = lines.firstOrNull()?.trim().orEmpty()
            val parts = requestLine.split(" ")
            if (parts.size < 3) return
            val method = parts[0].uppercase()
            val target = parts[1]

            if (method == "CONNECT") {
                val (destHost, destPort) = parseHostPort(target, 443) ?: return
                val upSock = try {
                    openUpstreamTunnel(destHost, destPort)
                } catch (_: Exception) {
                    writeSimpleError(cOut, "502 Bad Gateway")
                    return
                }
                activeSockets.add(upSock)
                try {
                    upSock.use { u ->
                        u.soTimeout = 0
                        c.soTimeout = 0
                        cOut.write("HTTP/1.1 200 Connection Established\r\n\r\n".toByteArray(Charsets.ISO_8859_1))
                        cOut.flush()
                        pipeBidirectional(cIn, cOut, u.getInputStream(), u.getOutputStream())
                    }
                } finally {
                    activeSockets.remove(upSock)
                }
            } else {
                // Plain HTTP request
                val targetUri = runCatching { URI(target) }.getOrNull()
                val hostHeaderVal = lines.firstOrNull { it.startsWith("Host:", ignoreCase = true) }
                    ?.substringAfter(":")?.trim().orEmpty()
                val parsedHostHeader = if (hostHeaderVal.isNotEmpty()) parseHostPort(hostHeaderVal, 80) else null
                val destHost = targetUri?.host?.trim('[', ']') ?: parsedHostHeader?.first ?: return
                val destPort = targetUri?.port?.takeIf { it > 0 } ?: parsedHostHeader?.second ?: 80
                if (upstream.scheme == "socks5") {
                    val upSock = try {
                        openSocks5Tunnel(destHost, destPort)
                    } catch (_: Exception) {
                        writeSimpleError(cOut, "502 Bad Gateway")
                        return
                    }
                    activeSockets.add(upSock)
                    try {
                        upSock.use { u ->
                            u.soTimeout = 0
                            c.soTimeout = 0
                            val uOut = u.getOutputStream()
                            uOut.write(headerBytes)
                            uOut.flush()
                            pipeBidirectional(cIn, cOut, u.getInputStream(), uOut)
                        }
                    } finally {
                        activeSockets.remove(upSock)
                    }
                } else {
                    val upSock = try {
                        openUpstreamSocket()
                    } catch (_: Exception) {
                        writeSimpleError(cOut, "502 Bad Gateway")
                        return
                    }
                    activeSockets.add(upSock)
                    try {
                        upSock.use { u ->
                            u.soTimeout = 0
                            c.soTimeout = 0
                            val uOut = u.getOutputStream()
                            val injected = injectProxyAuthHeader(headerText)
                            uOut.write(injected.toByteArray(Charsets.ISO_8859_1))
                            uOut.flush()
                            pipeBidirectional(cIn, cOut, u.getInputStream(), uOut)
                        }
                    } finally {
                        activeSockets.remove(upSock)
                    }
                }
            }
        }
    }

    private fun openUpstreamSocket(): Socket {
        val raw = Socket()
        try {
            raw.connect(InetSocketAddress(upstream.host, upstream.port), 12_000)
            if (upstream.scheme == "https") {
                val sslFactory = SSLSocketFactory.getDefault() as SSLSocketFactory
                val ssl = sslFactory.createSocket(raw, upstream.host, upstream.port, true) as SSLSocket
                ssl.soTimeout = 15_000
                ssl.startHandshake()
                return ssl
            }
            return raw
        } catch (e: Exception) {
            runCatching { raw.close() }
            throw e
        }
    }

    private fun openUpstreamTunnel(destHost: String, destPort: Int): Socket {
        return if (upstream.scheme == "socks5") {
            openSocks5Tunnel(destHost, destPort)
        } else {
            openHttpConnectTunnel(destHost, destPort)
        }
    }

    private fun openHttpConnectTunnel(destHost: String, destPort: Int): Socket {
        val sock = openUpstreamSocket()
        try {
            sock.soTimeout = 15_000
            val out = sock.getOutputStream()
            val formattedHost = if (destHost.contains(':') && !destHost.startsWith("[")) "[$destHost]" else destHost
            val sb = StringBuilder()
            sb.append("CONNECT ").append(formattedHost).append(':').append(destPort).append(" HTTP/1.1\r\n")
            sb.append("Host: ").append(formattedHost).append(':').append(destPort).append("\r\n")
            buildBasicProxyAuth()?.let { sb.append("Proxy-Authorization: ").append(it).append("\r\n") }
            sb.append("Proxy-Connection: Keep-Alive\r\n\r\n")
            out.write(sb.toString().toByteArray(Charsets.ISO_8859_1))
            out.flush()
            val respHeaders = readHttpHeaders(sock.getInputStream())
                ?: throw IOException("Upstream proxy closed connection")
            val statusLine = String(respHeaders, Charsets.ISO_8859_1).substringBefore("\r\n")
            if (!statusLine.contains(" 200 ")) {
                throw IOException("Upstream CONNECT failed: $statusLine")
            }
            return sock
        } catch (e: Exception) {
            runCatching { sock.close() }
            throw e
        }
    }

    private fun openSocks5Tunnel(destHost: String, destPort: Int): Socket {
        val sock = Socket()
        try {
            sock.connect(InetSocketAddress(upstream.host, upstream.port), 12_000)
            sock.soTimeout = 15_000
            val inp = sock.getInputStream()
            val out = sock.getOutputStream()

            if (upstream.hasAuth) {
                out.write(byteArrayOf(0x05, 0x02, 0x00, 0x02))
            } else {
                out.write(byteArrayOf(0x05, 0x01, 0x00))
            }
            out.flush()
            val greetResp = readExact(inp, 2)
            if (greetResp[0] != 0x05.toByte()) {
                throw IOException("Invalid SOCKS5 version")
            }
            when (greetResp[1].toInt() and 0xFF) {
                0x00 -> Unit
                0x02 -> {
                    val uBytes = upstream.username.orEmpty().toByteArray(Charsets.UTF_8)
                    val pBytes = upstream.password.orEmpty().toByteArray(Charsets.UTF_8)
                    if (uBytes.size > 255 || pBytes.size > 255) {
                        throw IOException("SOCKS5 credentials too long")
                    }
                    val authReq = ByteArray(3 + uBytes.size + pBytes.size)
                    authReq[0] = 0x01
                    authReq[1] = uBytes.size.toByte()
                    System.arraycopy(uBytes, 0, authReq, 2, uBytes.size)
                    authReq[2 + uBytes.size] = pBytes.size.toByte()
                    System.arraycopy(pBytes, 0, authReq, 3 + uBytes.size, pBytes.size)
                    out.write(authReq)
                    out.flush()
                    val authResp = readExact(inp, 2)
                    if (authResp[1] != 0x00.toByte()) {
                        throw IOException("SOCKS5 authentication failed")
                    }
                }
                else -> throw IOException("SOCKS5 auth method unsupported")
            }

            val hostBytes = destHost.toByteArray(Charsets.UTF_8)
            if (hostBytes.size > 255) {
                throw IOException("Destination host too long")
            }
            val req = ByteArray(7 + hostBytes.size)
            req[0] = 0x05
            req[1] = 0x01 // CONNECT
            req[2] = 0x00
            req[3] = 0x03 // DOMAINNAME
            req[4] = hostBytes.size.toByte()
            System.arraycopy(hostBytes, 0, req, 5, hostBytes.size)
            req[5 + hostBytes.size] = ((destPort shr 8) and 0xFF).toByte()
            req[6 + hostBytes.size] = (destPort and 0xFF).toByte()
            out.write(req)
            out.flush()

            val head = readExact(inp, 4)
            if (head[1] != 0x00.toByte()) {
                throw IOException("SOCKS5 connect rejected: ${head[1]}")
            }
            when (head[3].toInt() and 0xFF) {
                0x01 -> readExact(inp, 4 + 2)
                0x03 -> {
                    val len = readExact(inp, 1)[0].toInt() and 0xFF
                    readExact(inp, len + 2)
                }
                0x04 -> readExact(inp, 16 + 2)
                else -> throw IOException("Unknown SOCKS5 ATYP")
            }
            return sock
        } catch (e: Exception) {
            runCatching { sock.close() }
            throw e
        }
    }

    private fun buildBasicProxyAuth(): String? {
        if (!upstream.hasAuth) return null
        val creds = "${upstream.username.orEmpty()}:${upstream.password.orEmpty()}"
        val encoded = Base64.encodeToString(creds.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
        return "Basic $encoded"
    }

    private fun injectProxyAuthHeader(rawHeaders: String): String {
        val auth = buildBasicProxyAuth() ?: return rawHeaders
        val endIdx = rawHeaders.indexOf("\r\n\r\n")
        if (endIdx < 0) return rawHeaders
        return rawHeaders.substring(0, endIdx) + "\r\nProxy-Authorization: $auth\r\n\r\n"
    }

    private fun pipeBidirectional(cIn: InputStream, cOut: OutputStream, uIn: InputStream, uOut: OutputStream) {
        val f = pool.submit {
            try {
                cIn.copyTo(uOut)
                uOut.flush()
            } catch (_: Exception) {}
        }
        try {
            uIn.copyTo(cOut)
            cOut.flush()
        } catch (_: Exception) {} finally {
            f.cancel(true)
        }
    }

    private fun readHttpHeaders(inp: InputStream): ByteArray? {
        val buf = ByteArrayOutputStream(512)
        var state = 0
        while (buf.size() < 16_384) {
            val b = inp.read()
            if (b < 0) return null
            buf.write(b)
            state = when {
                state == 0 && b == '\r'.code -> 1
                state == 1 && b == '\n'.code -> 2
                state == 2 && b == '\r'.code -> 3
                state == 3 && b == '\n'.code -> 4
                b == '\r'.code -> 1
                else -> 0
            }
            if (state == 4) return buf.toByteArray()
        }
        return null
    }

    private fun readExact(inp: InputStream, n: Int): ByteArray {
        val buf = ByteArray(n)
        var off = 0
        while (off < n) {
            val r = inp.read(buf, off, n - off)
            if (r < 0) throw IOException("Unexpected EOF")
            off += r
        }
        return buf
    }

    private fun parseHostPort(target: String, defaultPort: Int): Pair<String, Int>? {
        val idx = target.lastIndexOf(':')
        return if (idx > 0 && idx < target.length - 1) {
            val h = target.substring(0, idx).trim('[', ']')
            val p = target.substring(idx + 1).toIntOrNull() ?: return null
            if (h.isEmpty() || p !in 1..65535) null else h to p
        } else {
            val h = target.trim('[', ']')
            if (h.isEmpty()) null else h to defaultPort
        }
    }

    private fun writeSimpleError(out: OutputStream, status: String) {
        try {
            out.write("HTTP/1.1 $status\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray(Charsets.ISO_8859_1))
            out.flush()
        } catch (_: Exception) {}
    }
}
