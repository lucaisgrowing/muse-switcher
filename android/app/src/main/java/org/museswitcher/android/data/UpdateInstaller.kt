package org.museswitcher.android.data

import org.museswitcher.android.ui.AppLang
import org.museswitcher.android.ui.UiLocale
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.museswitcher.android.BuildConfig
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/**
 * In-app APK updater with per-hop trusted host validation, mandatory SHA-256 verification
 * (preferring GitHub Releases' native `asset.digest` field with `.sha256` fallback),
 * and FileProvider system package installer launch.
 */
object UpdateInstaller {
    private const val MAX_REDIRECTS = 5
    private const val MAX_APK_BYTES = 100L * 1024L * 1024L
    private const val MAX_SHA_BYTES = 4096
    private val REDIRECT_CODES = setOf(301, 302, 303, 307, 308)

    enum class InstallOutcome {
        INSTALLER_LAUNCHED,
        PERMISSION_REQUIRED,
    }

    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()

    private fun executeTrustedGet(initialUrl: String, locale: UiLocale): Response {
        var currentUrl = initialUrl
        for (hop in 0..MAX_REDIRECTS) {
            require(WebDavSync.isTrustedReleaseDownloadUrl(currentUrl)) {
                AppLang.tr(locale, "已拦截不受信任的更新域名 / Untrusted update host blocked", "Untrusted update host blocked", "신뢰할 수 없는 업데이트 호스트를 차단했습니다", "Заблокирован недоверенный хост обновления")
            }
            val req = Request.Builder()
                .url(currentUrl)
                .header("User-Agent", "MuseSwitcherAndroid/${BuildConfig.VERSION_NAME}")
                .build()
            val resp = client.newCall(req).execute()
            if (resp.code in REDIRECT_CODES) {
                val loc = resp.header("Location")?.trim().orEmpty()
                resp.close()
                if (loc.isEmpty()) {
                    throw IllegalStateException(AppLang.tr(locale, "重定向缺少目标地址 / Missing redirect location", "Missing redirect location", "리디렉션 대상 URL이 없습니다", "Отсутствует адрес перенаправления"))
                }
                val resolved = resp.request.url.resolve(loc)?.toString()
                    ?: throw IllegalStateException(AppLang.tr(locale, "重定向地址无效 / Invalid redirect URL", "Invalid redirect URL", "리디렉션 URL이 올바르지 않습니다", "Некорректный URL перенаправления"))
                currentUrl = resolved
                continue
            }
            return resp
        }
        throw IllegalStateException(AppLang.tr(locale, "更新重定向次数过多 / Too many redirects", "Too many redirects", "리디렉션 횟수가 너무 많습니다", "Слишком много перенаправлений при обновлении"))
    }

    private fun resolveExpectedSha256(info: ReleaseUpdateInfo, locale: UiLocale): String {
        WebDavSync.parseGithubSha256Digest(info.apkSha256)?.let { return it }
        val shaUrl = info.apkSha256Url
            ?: throw IllegalStateException(AppLang.tr(locale, "该版本缺少官方 SHA-256 校验指纹，已中止自动安装 / Missing official SHA-256 digest", "Missing official SHA-256 digest; automatic installation stopped", "공식 SHA-256 체크섬이 없어 자동 설치를 중단했습니다", "Отсутствует официальная контрольная сумма SHA-256; автоустановка остановлена"))
        executeTrustedGet(shaUrl, locale).use { resp ->
            if (!resp.isSuccessful) {
                throw IllegalStateException(AppLang.tr(locale, "无法获取 SHA-256 校验文件 / Failed to fetch SHA-256 (HTTP ${resp.code})", "Failed to fetch SHA-256 (HTTP ${resp.code})", "SHA-256 체크섬 파일을 가져오지 못했습니다(HTTP ${resp.code})", "Не удалось загрузить файл SHA-256 (HTTP ${resp.code})"))
            }
            val stream = resp.body?.byteStream()
                ?: throw IllegalStateException(AppLang.tr(locale, "SHA-256 校验文件为空 / Empty SHA-256 file", "Empty SHA-256 file", "SHA-256 체크섬 파일이 비어 있습니다", "Файл контрольной суммы SHA-256 пуст"))
            val body = String(WebDavSync.readBoundedBytes(stream, MAX_SHA_BYTES, locale), Charsets.UTF_8)
            val first = body.trim().split(Regex("\\s+")).firstOrNull()
            return WebDavSync.parseGithubSha256Digest(first)
                ?: throw IllegalStateException(AppLang.tr(locale, "SHA-256 校验文件格式无效 / Invalid SHA-256 checksum format", "Invalid SHA-256 checksum format", "SHA-256 체크섬 형식이 올바르지 않습니다", "Неверный формат контрольной суммы SHA-256"))
        }
    }

    /**
     * Downloads the APK to app cache, verifies its SHA-256 checksum, and returns the verified File.
     */
    suspend fun downloadAndVerifyApk(
        context: Context,
        info: ReleaseUpdateInfo,
        locale: UiLocale = AppLang.resolve("system"),
        onProgress: (Float) -> Unit,
    ): File = withContext(Dispatchers.IO) {
        val downloadUrl = info.apkDownloadUrl
            ?: throw IllegalStateException(AppLang.tr(locale, "当前 Release 暂未包含 Android APK / No Android APK in this release", "No Android APK in this release", "이 릴리스에는 Android APK가 없습니다", "В этом релизе нет Android APK"))
        require(WebDavSync.isTrustedReleaseDownloadUrl(downloadUrl)) {
            AppLang.tr(locale, "更新下载地址非官方受信任域名 / Untrusted APK download URL", "Untrusted APK download URL", "신뢰할 수 없는 APK 다운로드 URL입니다", "Недоверенный URL загрузки APK")
        }

        val expectedSha256 = resolveExpectedSha256(info, locale)

        val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
        val finalApk = File(updatesDir, "muse-switcher-update.apk")
        val tmpApk = File(updatesDir, "muse-switcher-update.apk.tmp")
        tmpApk.delete()

        val md = MessageDigest.getInstance("SHA-256")
        try {
            executeTrustedGet(downloadUrl, locale).use { resp ->
                if (!resp.isSuccessful) {
                    throw IllegalStateException(AppLang.tr(locale, "下载 APK 失败（HTTP ${resp.code}）", "APK download failed (HTTP ${resp.code})", "APK 다운로드 실패(HTTP ${resp.code})", "Не удалось скачать APK (HTTP ${resp.code})"))
                }
                val body = resp.body ?: throw IllegalStateException(AppLang.tr(locale, "下载响应体为空", "Empty download response", "다운로드 응답이 비어 있습니다", "Пустой ответ при загрузке"))
                val expectedTotal = maxOf(body.contentLength(), info.apkSizeBytes)
                if (expectedTotal > MAX_APK_BYTES) {
                    throw IllegalStateException(AppLang.tr(locale, "APK 超过安全大小上限（100MB）", "APK exceeds 100MB safety limit", "APK 크기가 안전 한도(100MB)를 초과했습니다", "Размер APK превышает безопасный лимит 100 МБ"))
                }
                var downloaded = 0L
                var lastProgressAtMs = 0L
                var lastProgressPct = 0f
                val buf = ByteArray(32 * 1024)
                body.byteStream().use { input ->
                    FileOutputStream(tmpApk).use { out ->
                        while (true) {
                            val n = input.read(buf)
                            if (n <= 0) break
                            downloaded += n
                            if (downloaded > MAX_APK_BYTES) {
                                throw IllegalStateException(AppLang.tr(locale, "APK 超过安全大小上限 / APK exceeds 100MB limit", "APK exceeds 100MB safety limit", "APK 크기가 안전 한도(100MB)를 초과했습니다", "Размер APK превышает безопасный лимит 100 МБ"))
                            }
                            out.write(buf, 0, n)
                            md.update(buf, 0, n)
                            if (expectedTotal > 0L) {
                                val pct = (downloaded.toFloat() / expectedTotal.toFloat()).coerceIn(0.02f, 0.98f)
                                val now = System.currentTimeMillis()
                                if (now - lastProgressAtMs >= 100L || pct - lastProgressPct >= 0.02f) {
                                    lastProgressAtMs = now
                                    lastProgressPct = pct
                                    onProgress(pct)
                                }
                            }
                        }
                    }
                }
            }
            val actualSha256 = md.digest().joinToString("") { "%02x".format(it) }
            if (!actualSha256.equals(expectedSha256, ignoreCase = true)) {
                tmpApk.delete()
                throw IllegalStateException(AppLang.tr(locale, "APK SHA-256 完整性校验失败，已删除损坏文件 / SHA-256 mismatch", "APK SHA-256 verification failed; corrupted file deleted", "APK SHA-256 무결성 검증 실패. 손상된 파일을 삭제했습니다", "Ошибка проверки SHA-256 APK; повреждённый файл удалён"))
            }
            finalApk.delete()
            if (!tmpApk.renameTo(finalApk)) {
                tmpApk.copyTo(finalApk, overwrite = true)
                tmpApk.delete()
            }
            onProgress(1f)
            finalApk
        } catch (e: Exception) {
            tmpApk.delete()
            throw e
        }
    }

    fun createUnknownSourcesIntent(context: Context): Intent = Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:${context.packageName}"),
    )

    /**
     * Launches the Android package installer for a verified APK, or signals that
     * the caller should request "Install unknown apps" permission first.
     */
    fun launchApkInstaller(context: Context, apkFile: File): InstallOutcome {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
            return InstallOutcome.PERMISSION_REQUIRED
        }
        val contentUri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile,
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(contentUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(installIntent)
        return InstallOutcome.INSTALLER_LAUNCHED
    }
}
