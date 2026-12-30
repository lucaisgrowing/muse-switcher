package org.museswitcher.android.data

import org.museswitcher.android.ui.AppLang
import org.museswitcher.android.ui.UiLocale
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

    fun readBoundedBytes(stream: java.io.InputStream, maxBytes: Int = MAX_BACKUP_BYTES, locale: UiLocale = AppLang.resolve("system")): ByteArray {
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
                AppLang.tr(locale, "文件过大（超过 $limitLabel 安全上限）", "File too large (exceeds the $limitLabel safety limit)", "파일 크기가 안전 한도($limitLabel)를 초과했습니다", "Файл слишком большой (превышен лимит $limitLabel)")
            }
            out.write(buf, 0, n)
        }
        return out.toByteArray()
    }

    fun resolveRemoteUrl(cfg: WebDavConfig, locale: UiLocale = AppLang.resolve("system")): HttpUrl {
        val base = cfg.url.trim().trimEnd('/')
        require(base.isNotEmpty()) { AppLang.tr(locale, "请先填写 WebDAV 服务器地址", "Enter the WebDAV server URL first", "먼저 WebDAV 서버 URL을 입력하세요", "Сначала введите URL сервера WebDAV") }
        val parsed = base.toHttpUrlOrNull() ?: throw IllegalArgumentException(AppLang.tr(locale, "WebDAV 地址格式无效", "Invalid WebDAV URL", "WebDAV URL 형식이 올바르지 않습니다", "Некорректный URL WebDAV"))
        require(parsed.scheme == "https" || (parsed.scheme == "http" && isLocalOrLanHost(parsed.host))) {
            AppLang.tr(locale, "仅支持 HTTPS WebDAV（或本机/局域网 HTTP）", "Only HTTPS WebDAV (or local/LAN HTTP) is supported", "HTTPS WebDAV(또는 로컬/내부 네트워크 HTTP)만 지원합니다", "Поддерживается только HTTPS WebDAV (или локальный/LAN HTTP)")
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
            AppLang.tr(locale, "同步文件名非法", "Invalid sync filename", "동기화 파일 이름이 올바르지 않습니다", "Недопустимое имя файла синхронизации")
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

    suspend fun testConnection(cfg: WebDavConfig, locale: UiLocale = AppLang.resolve("system")): String = withContext(Dispatchers.IO) {
        val rawBase = cfg.url.trim()
        val initial = rawBase.toHttpUrlOrNull() ?: throw IllegalArgumentException(AppLang.tr(locale, "WebDAV 地址格式无效", "Invalid WebDAV URL", "WebDAV URL 형식이 올바르지 않습니다", "Некорректный URL WebDAV"))
        require(initial.scheme == "https" || (initial.scheme == "http" && isLocalOrLanHost(initial.host))) {
            AppLang.tr(locale, "仅支持 HTTPS WebDAV（或本机/局域网 HTTP）", "Only HTTPS WebDAV (or local/LAN HTTP) is supported", "HTTPS WebDAV(또는 로컬/내부 네트워크 HTTP)만 지원합니다", "Поддерживается только HTTPS WebDAV (или локальный/LAN HTTP)")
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
                AppLang.tr(locale, "WebDAV 连接正常（HTTP ${resp.code}）", "WebDAV connection successful (HTTP ${resp.code})", "WebDAV 연결 성공(HTTP ${resp.code})", "Соединение с WebDAV успешно (HTTP ${resp.code})")
            } else if (resp.code == 401 || resp.code == 403) {
                throw IllegalStateException(AppLang.tr(locale, "鉴权失败（HTTP ${resp.code}），请检查用户名与应用密码", "Authentication failed (HTTP ${resp.code}); check the username and app password", "인증 실패(HTTP ${resp.code}). 사용자 이름과 앱 암호를 확인하세요", "Ошибка авторизации (HTTP ${resp.code}); проверьте логин и пароль приложения"))
            } else {
                throw IllegalStateException(AppLang.tr(locale, "服务器返回 HTTP ${resp.code}", "Server returned HTTP ${resp.code}", "서버 응답: HTTP ${resp.code}", "Сервер вернул HTTP ${resp.code}"))
            }
        }
    }

    private fun ensureParentDirs(fileUrl: HttpUrl, cfg: WebDavConfig) {
        val segs = fileUrl.pathSegments.filter { it.isNotEmpty() }
        if (segs.size < 2) return
        val dirSegs = segs.dropLast(1)
        val startIdx = if (dirSegs.firstOrNull()?.equals("dav", ignoreCase = true) == true && dirSegs.size >= 2) 1 else 0
        for (endIdx in startIdx until dirSegs.size) {
            val builder = fileUrl.newBuilder().encodedPath("/")
            for (i in 0..endIdx) {
                builder.addPathSegment(dirSegs[i])
            }
            builder.addPathSegment("")
            val reqBuilder = Request.Builder()
                .url(builder.build())
                .method("MKCOL", ByteArray(0).toRequestBody(null))
                .header("User-Agent", "MuseSwitcherAndroid/1.0")
            authHeader(cfg)?.let { reqBuilder.header("Authorization", it) }
            runCatching { httpClient.newCall(reqBuilder.build()).execute().close() }
        }
    }

    suspend fun pushBackup(cfg: WebDavConfig, envelopeJson: String, locale: UiLocale = AppLang.resolve("system")): String = withContext(Dispatchers.IO) {
        val url = resolveRemoteUrl(cfg, locale)
        fun buildPut(): Request {
            val reqBuilder = Request.Builder()
                .url(url)
                .put(envelopeJson.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .header("User-Agent", "MuseSwitcherAndroid/1.0")
            authHeader(cfg)?.let { reqBuilder.header("Authorization", it) }
            return reqBuilder.build()
        }

        var code = httpClient.newCall(buildPut()).execute().use { it.code }
        if (code == 409 || code == 404) {
            ensureParentDirs(url, cfg)
            code = httpClient.newCall(buildPut()).execute().use { it.code }
        }
        if (code in 200..299) {
            AppLang.tr(locale, "已加密上传到 WebDAV（${cfg.filename.ifBlank { "muse-switcher-sync.musebackup" }}）", "Encrypted backup uploaded to WebDAV (${cfg.filename.ifBlank { "muse-switcher-sync.musebackup" }})", "WebDAV에 암호화된 백업을 업로드했습니다(${cfg.filename.ifBlank { "muse-switcher-sync.musebackup" }})", "Шифрованный бэкап загружен в WebDAV (${cfg.filename.ifBlank { "muse-switcher-sync.musebackup" }})")
        } else {
            throw IllegalStateException(AppLang.tr(locale, "上传失败（HTTP $code）", "Upload failed (HTTP $code)", "업로드 실패(HTTP $code)", "Ошибка загрузки (HTTP $code)"))
        }
    }

    suspend fun pullBackupBytes(cfg: WebDavConfig, locale: UiLocale = AppLang.resolve("system")): ByteArray = withContext(Dispatchers.IO) {
        val url = resolveRemoteUrl(cfg, locale)
        val reqBuilder = Request.Builder()
            .url(url)
            .get()
            .header("User-Agent", "MuseSwitcherAndroid/1.0")
        authHeader(cfg)?.let { reqBuilder.header("Authorization", it) }

        httpClient.newCall(reqBuilder.build()).execute().use { resp ->
            if (resp.code == 404) {
                throw IllegalStateException(AppLang.tr(locale, "云端尚未找到备份文件，请先在电脑端或本机上传", "No backup file found on server; upload from desktop or this device first", "서버에서 백업 파일을 찾지 못했습니다. 먼저 데스크톱 또는 이 기기에서 업로드하세요", "Файл бэкапа не найден на сервере; сначала загрузите его с ПК или этого устройства"))
            }
            if (resp.code !in 200..299) {
                throw IllegalStateException(AppLang.tr(locale, "拉取失败（HTTP ${resp.code}）", "Download failed (HTTP ${resp.code})", "다운로드 실패(HTTP ${resp.code})", "Ошибка скачивания (HTTP ${resp.code})"))
            }
            val contentLen = resp.body?.contentLength() ?: -1L
            require(contentLen <= MAX_BACKUP_BYTES) { AppLang.tr(locale, "备份文件过大（超过 32MB 安全上限）", "Backup file exceeds the 32MB safety limit", "백업 파일 크기가 안전 한도(32MB)를 초과했습니다", "Размер файла бэкапа превышает безопасный лимит 32 МБ") }
            val stream = resp.body?.byteStream() ?: throw IllegalStateException(AppLang.tr(locale, "云端返回内容为空", "Empty server response", "서버 응답이 비어 있습니다", "Пустой ответ сервера"))
            stream.use { readBoundedBytes(it, MAX_BACKUP_BYTES, locale) }
        }
    }

    suspend fun fetchLatestRelease(currentVersion: String, locale: UiLocale = AppLang.resolve("system")): ReleaseUpdateInfo = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url("https://api.github.com/repos/lucaisgrowing/muse-switcher/releases/latest")
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "MuseSwitcherAndroid/$currentVersion")
            .build()

        httpClient.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                throw IllegalStateException(AppLang.tr(locale, "检查更新失败 / Update check failed (HTTP ${resp.code})", "Update check failed (HTTP ${resp.code})", "업데이트 확인 실패(HTTP ${resp.code})", "Не удалось проверить обновления (HTTP ${resp.code})"))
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
                releaseNotesId = extractOptionalSectionNotes(dto.body, "Bahasa Indonesia")
                    .ifBlank { extractOptionalSectionNotes(dto.body, "Indonesian") },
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

    private fun extractOptionalSectionNotes(body: String, heading: String): String {
        val escaped = Regex.escape(heading)
        val regex = Regex("""(?:^|\n)#{1,3}\s*$escaped\s*\n([\s\S]*?)(?=\n#{1,3}\s|$)""", RegexOption.IGNORE_CASE)
        return regex.find(body)?.groupValues?.getOrNull(1)?.trim().orEmpty()
    }

    private fun extractSectionNotes(body: String, heading: String): String {
        return extractOptionalSectionNotes(body, heading).ifEmpty { body.trim() }
    }
}
