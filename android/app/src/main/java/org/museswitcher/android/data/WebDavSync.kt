package org.museswitcher.android.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Credentials
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

/**
 * WebDAV sync client (compatible with desktop `muse-switcher-sync.musebackup`)
 * and trusted-host GitHub Release checker.
 */
object WebDavSync {
    private val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(25, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()

    private val TRUSTED_RELEASE_HOSTS = setOf(
        "github.com",
        "api.github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
    )

    private const val MAX_BACKUP_BYTES = 32 * 1024 * 1024

    fun readBoundedBytes(stream: java.io.InputStream, maxBytes: Int = MAX_BACKUP_BYTES): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        val buf = ByteArray(16 * 1024)
        var total = 0
        while (true) {
            val n = stream.read(buf)
            if (n <= 0) break
            total += n
            require(total <= maxBytes) {
                val limitLabel = if (maxBytes >= 1024 * 1024) {
                    "${maxBytes / (1024 * 1024)}MB"
                } else {
                    "${(maxBytes / 1024).coerceAtLeast(1)}KB"
                }
                "文件过大（超过 $limitLabel 安全上限）"
            }
            out.write(buf, 0, n)
        }
        return out.toByteArray()
    }

    fun resolveRemoteUrl(cfg: WebDavConfig): HttpUrl {
        val base = cfg.url.trim().trimEnd('/')
        require(base.isNotEmpty()) { "请先填写 WebDAV 服务器地址" }
        val parsed = base.toHttpUrlOrNull() ?: throw IllegalArgumentException("WebDAV 地址格式无效")
        require(parsed.scheme == "https" || (parsed.scheme == "http" && isLocalOrLanHost(parsed.host))) {
            "仅支持 HTTPS WebDAV（或本机/局域网 HTTP）"
        }
        val rawName = cfg.filename.trim().ifEmpty { "muse-switcher-sync.musebackup" }
        require(
            rawName != "." &&
                !rawName.contains("..") &&
                !rawName.contains('/') &&
                !rawName.contains('\\') &&
                !rawName.contains('?') &&
                !rawName.contains('#')
        ) {
            "同步文件名非法"
        }
        return parsed.newBuilder()
            .query(null)
            .fragment(null)
            .addPathSegment(rawName)
            .build()
    }

    private fun isLocalOrLanHost(host: String): Boolean {
        val h = host.trim('[', ']').lowercase()
        if (h == "localhost" || h == "::1" || h.endsWith(".local")) return true
        val parts = h.split('.')
        if (parts.size != 4) return false
        val octets = parts.map { it.toIntOrNull() ?: return false }
        if (octets.any { it !in 0..255 }) return false
        if (octets.joinToString(".") != h) return false
        val (a, b) = octets[0] to octets[1]
        return a == 127 || a == 10 || (a == 192 && b == 168) || (a == 172 && b in 16..31) || (a == 100 && b in 64..127)
    }

    private fun authHeader(cfg: WebDavConfig): String? {
        if (cfg.username.isBlank() && cfg.password.isBlank()) return null
        return Credentials.basic(cfg.username, cfg.password, Charsets.UTF_8)
    }

    suspend fun testConnection(cfg: WebDavConfig): String = withContext(Dispatchers.IO) {
        val rawBase = cfg.url.trim()
        val initial = rawBase.toHttpUrlOrNull() ?: throw IllegalArgumentException("WebDAV 地址格式无效")
        require(initial.scheme == "https" || (initial.scheme == "http" && isLocalOrLanHost(initial.host))) {
            "仅支持 HTTPS WebDAV（或本机/局域网 HTTP）"
        }
        val builder = initial.newBuilder().query(null).fragment(null)
        if (initial.pathSegments.lastOrNull()?.isNotEmpty() == true) {
            builder.addPathSegment("")
        }
        val parsed = builder.build()
        val reqBuilder = Request.Builder()
            .url(parsed)
            .method("OPTIONS", null)
            .header("User-Agent", "MuseSwitcherAndroid/1.0")
        authHeader(cfg)?.let { reqBuilder.header("Authorization", it) }

        httpClient.newCall(reqBuilder.build()).execute().use { resp ->
            if (resp.code in 200..299 || resp.code == 207) {
                "WebDAV 连接正常（HTTP ${resp.code}）"
            } else if (resp.code == 401 || resp.code == 403) {
                throw IllegalStateException("鉴权失败（HTTP ${resp.code}），请检查用户名与应用密码")
            } else {
                throw IllegalStateException("服务器返回 HTTP ${resp.code}")
            }
        }
    }

    suspend fun pushBackup(cfg: WebDavConfig, envelopeJson: String): String = withContext(Dispatchers.IO) {
        val url = resolveRemoteUrl(cfg)
        val reqBuilder = Request.Builder()
            .url(url)
            .put(envelopeJson.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .header("User-Agent", "MuseSwitcherAndroid/1.0")
        authHeader(cfg)?.let { reqBuilder.header("Authorization", it) }

        httpClient.newCall(reqBuilder.build()).execute().use { resp ->
            if (resp.code in 200..299) {
                "已加密上传到 WebDAV（${cfg.filename.ifBlank { "muse-switcher-sync.musebackup" }}）"
            } else {
                throw IllegalStateException("上传失败（HTTP ${resp.code}）")
            }
        }
    }

    suspend fun pullBackupBytes(cfg: WebDavConfig): ByteArray = withContext(Dispatchers.IO) {
        val url = resolveRemoteUrl(cfg)
        val reqBuilder = Request.Builder()
            .url(url)
            .get()
            .header("User-Agent", "MuseSwitcherAndroid/1.0")
        authHeader(cfg)?.let { reqBuilder.header("Authorization", it) }

        httpClient.newCall(reqBuilder.build()).execute().use { resp ->
            if (resp.code == 404) {
                throw IllegalStateException("云端尚未找到备份文件，请先在电脑端或本机上传")
            }
            if (resp.code !in 200..299) {
                throw IllegalStateException("拉取失败（HTTP ${resp.code}）")
            }
            val contentLen = resp.body?.contentLength() ?: -1L
            require(contentLen <= MAX_BACKUP_BYTES) { "备份文件过大（超过 32MB 安全上限）" }
            val stream = resp.body?.byteStream() ?: throw IllegalStateException("云端返回内容为空")
            stream.use { readBoundedBytes(it, MAX_BACKUP_BYTES) }
        }
    }

    suspend fun fetchLatestRelease(currentVersion: String): ReleaseUpdateInfo = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("https://api.github.com/repos/lucaisgrowing/muse-switcher/releases/latest")
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "MuseSwitcherAndroid/$currentVersion")
            .build()

        httpClient.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                throw IllegalStateException("检查更新失败 / Update check failed (HTTP ${resp.code})")
            }
            val text = resp.body?.string().orEmpty()
            val dto = MuseJson.decodeFromString(GitHubReleaseDto.serializer(), text)
            val remoteVer = dto.tagName.trimStart('v', 'V')
            val apkAsset = dto.assets.firstOrNull {
                it.name.endsWith(".apk", ignoreCase = true) && isTrustedReleaseDownloadUrl(it.browserDownloadUrl)
            }
            val exactShaName = apkAsset?.name?.let { "$it.sha256" }
            val shaAsset = dto.assets.firstOrNull {
                exactShaName != null &&
                    it.name.equals(exactShaName, ignoreCase = true) &&
                    isTrustedReleaseDownloadUrl(it.browserDownloadUrl)
            } ?: dto.assets.firstOrNull {
                it.name.endsWith(".apk.sha256", ignoreCase = true) && isTrustedReleaseDownloadUrl(it.browserDownloadUrl)
            }
            val safeHtmlUrl = if (isTrustedUrl(dto.htmlUrl)) {
                dto.htmlUrl
            } else {
                "https://github.com/lucaisgrowing/muse-switcher/releases"
            }
            ReleaseUpdateInfo(
                tagName = dto.tagName,
                version = remoteVer,
                releaseNotesZh = extractSectionNotes(dto.body, "中文"),
                releaseNotesEn = extractSectionNotes(dto.body, "English"),
                htmlUrl = safeHtmlUrl,
                apkDownloadUrl = apkAsset?.browserDownloadUrl,
                apkSha256 = parseGithubSha256Digest(apkAsset?.digest),
                apkSha256Url = shaAsset?.browserDownloadUrl,
                apkSizeBytes = apkAsset?.size ?: 0L,
                hasUpdate = compareSemver(remoteVer, currentVersion) > 0,
            )
        }
    }

    fun parseGithubSha256Digest(raw: String?): String? {
        val trimmed = raw?.trim()?.lowercase() ?: return null
        val hex = if (trimmed.startsWith("sha256:")) trimmed.removePrefix("sha256:") else trimmed
        return if (hex.length == 64 && hex.all { it in '0'..'9' || it in 'a'..'f' }) hex else null
    }

    fun isTrustedUrl(raw: String): Boolean {
        val u = raw.toHttpUrlOrNull() ?: return false
        if (u.scheme != "https") return false
        val host = u.host.lowercase()
        if (!TRUSTED_RELEASE_HOSTS.contains(host)) return false
        val p = u.encodedPath
        return when (host) {
            "github.com" -> p == "/lucaisgrowing/muse-switcher" || p.startsWith("/lucaisgrowing/muse-switcher/")
            "api.github.com" -> p.startsWith("/repos/lucaisgrowing/muse-switcher/")
            else -> true
        }
    }

    fun isTrustedReleaseDownloadUrl(raw: String): Boolean {
        val u = raw.toHttpUrlOrNull() ?: return false
        if (u.scheme != "https") return false
        val host = u.host.lowercase()
        return when (host) {
            "github.com" -> u.encodedPath.startsWith("/lucaisgrowing/muse-switcher/releases/download/")
            "objects.githubusercontent.com", "release-assets.githubusercontent.com" -> true
            else -> false
        }
    }

    fun compareSemver(a: String, b: String): Int {
        val pa = a.split('-', '+')[0].split('.').map { it.toIntOrNull() ?: 0 }
        val pb = b.split('-', '+')[0].split('.').map { it.toIntOrNull() ?: 0 }
        for (i in 0 until maxOf(pa.size, pb.size)) {
            val va = pa.getOrElse(i) { 0 }
            val vb = pb.getOrElse(i) { 0 }
            if (va != vb) return va.compareTo(vb)
        }
        return 0
    }

    private fun extractSectionNotes(body: String, heading: String): String {
        val escaped = Regex.escape(heading)
        val regex = Regex("""(?:^|\n)#{1,3}\s*$escaped\s*\n([\s\S]*?)(?=\n#{1,3}\s|$)""")
        return regex.find(body)?.groupValues?.getOrNull(1)?.trim()?.takeIf { it.isNotEmpty() }
            ?: body.trim()
    }
}
