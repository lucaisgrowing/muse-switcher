package org.museswitcher.android.webview

import android.content.ContentValues
import android.content.Context
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Base64
import okhttp3.Call
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Request
import org.museswitcher.android.net.AccountProxyManager
import org.museswitcher.android.ui.AppLang
import org.museswitcher.android.ui.UiLocale
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.URI
import java.net.URLDecoder
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

enum class MediaCategory {
    VIDEO,
    IMAGE,
    DOWNLOAD,
}

data class SniffedMedia(
    val mimeType: String,
    val extension: String?,
)

data class SavedMediaResult(
    val fileName: String,
    val mimeType: String,
    val category: MediaCategory,
    val displayLocation: String,
)

data class DownloadProgressState(
    val id: String,
    val fileName: String,
    val receivedBytes: Long,
    val totalBytes: Long, // <= 0 means indeterminate
)

/**
 * Handles WebView downloads on Android:
 * - Supports `https://` via fail-closed proxied OkHttp with safe redirect handling (no cross-origin cookie leak, no HTTPS downgrade, no loopback/private redirect)
 * - Supports `blob:` and `data:` downloads via chunked JS-to-native streaming (lazy background disk I/O, 60s inactivity reaper)
 * - Sniffs real media magic bytes and saves videos/images directly into Android MediaStore
 *   (`Movies/MuseSwitcher` / `Pictures/MuseSwitcher`) so they immediately appear in the phone Gallery.
 */
class MediaDownloadHelper(
    private val context: Context,
    private val proxyManager: AccountProxyManager,
    private val onProgressChanged: (DownloadProgressState?) -> Unit = {},
) {
    private data class BlobTransfer(
        val id: String,
        val suggestedFileName: String?,
        val declaredMime: String?,
        val locale: UiLocale,
        val onToast: (String) -> Unit,
        var tempFile: File? = null,
        var output: OutputStream? = null,
        var bytesWritten: Long = 0L,
        var failureReason: String? = null,
        @Volatile var lastActivityMs: Long = System.currentTimeMillis(),
    )

    private val mainHandler = Handler(Looper.getMainLooper())
    private val destroyed = AtomicBoolean(false)
    private val activeHttpCalls = ConcurrentHashMap.newKeySet<Call>()
    private val httpExecutor = Executors.newCachedThreadPool { r ->
        Thread(r, "muse-dl-http").apply { isDaemon = true }
    }
    private val blobExecutor = Executors.newSingleThreadExecutor { r ->
        Thread(r, "muse-dl-blob").apply { isDaemon = true }
    }
    private val reaperExecutor = Executors.newSingleThreadScheduledExecutor { r ->
        Thread(r, "muse-dl-reaper").apply { isDaemon = true }
    }
    private val activeBlobTransfers = ConcurrentHashMap<String, BlobTransfer>()
    private val activeDownloadStates = LinkedHashMap<String, DownloadProgressState>()

    private fun publishProgress() {
        if (destroyed.get()) return
        // Read current map state inside mainHandler.post so out-of-order background threads
        // can never deliver a stale non-null snapshot after completion clears it.
        mainHandler.post {
            if (destroyed.get()) return@post
            val snapshot = synchronized(activeDownloadStates) {
                activeDownloadStates.values.lastOrNull()
            }
            onProgressChanged(snapshot)
        }
    }

    private fun updateDownloadProgress(id: String, fileName: String, receivedBytes: Long, totalBytes: Long) {
        synchronized(activeDownloadStates) {
            activeDownloadStates[id] = DownloadProgressState(id, fileName, receivedBytes, totalBytes)
        }
        publishProgress()
    }

    private fun clearDownloadProgress(id: String) {
        val removed = synchronized(activeDownloadStates) {
            activeDownloadStates.remove(id) != null
        }
        if (removed) {
            publishProgress()
        }
    }

    init {
        // Prune orphaned temp files older than 1 hour from prior crashes
        blobExecutor.execute {
            runCatching {
                val dir = File(context.cacheDir, "downloads")
                val cutoff = System.currentTimeMillis() - 3_600_000L
                dir.listFiles()?.forEach { f ->
                    if (f.isFile && f.name.endsWith(".tmp") && f.lastModified() < cutoff) {
                        f.delete()
                    }
                }
            }
        }
        reaperExecutor.scheduleWithFixedDelay({
            if (destroyed.get()) return@scheduleWithFixedDelay
            val now = System.currentTimeMillis()
            val expired = activeBlobTransfers.values.filter { now - it.lastActivityMs > BLOB_IDLE_TIMEOUT_MS }
            if (expired.isEmpty()) return@scheduleWithFixedDelay
            blobExecutor.execute {
                for (t in expired) {
                    if (activeBlobTransfers.remove(t.id) != null) {
                        clearDownloadProgress(t.id)
                        closeAndDelete(t)
                        postToastSafe(
                            t.onToast,
                            AppLang.tr(
                                t.locale,
                                "保存超时，请重试",
                                "Save timed out, please retry",
                                "저장 시간이 초과되었습니다. 다시 시도해 주세요",
                                "Превышено время ожидания сохранения, повторите попытку",
                            ),
                        )
                    }
                }
            }
        }, 30, 30, TimeUnit.SECONDS)
    }

    private fun cacheDownloadDir(): File =
        File(context.cacheDir, "downloads").apply { mkdirs() }

    private fun postToastSafe(onToast: (String) -> Unit, msg: String) {
        if (destroyed.get()) return
        mainHandler.post {
            if (!destroyed.get()) onToast(msg)
        }
    }

    fun downloadHttpsUrl(
        url: String,
        proxyUrl: String?,
        cookieProvider: (String) -> String?,
        userAgent: String,
        contentDisposition: String?,
        declaredMime: String?,
        locale: UiLocale,
        onToast: (String) -> Unit,
    ) {
        if (destroyed.get()) return
        val dlId = UUID.randomUUID().toString()
        val initialName = pickBestFileName(contentDisposition, null, url)
        updateDownloadProgress(dlId, initialName, 0L, -1L)
        postToastSafe(
            onToast,
            AppLang.tr(
                locale,
                "开始下载：$initialName",
                "Download started: $initialName",
                "다운로드 시작: $initialName",
                "Начата загрузка: $initialName",
            ),
        )

        httpExecutor.execute {
            if (destroyed.get()) {
                clearDownloadProgress(dlId)
                return@execute
            }
            val tempFile = File(cacheDownloadDir(), "http_${UUID.randomUUID()}.tmp")
            try {
                val originHost = url.toHttpUrlOrNull()?.host?.lowercase()
                    ?: throw IllegalArgumentException("Invalid HTTPS URL")
                proxyManager.buildDownloadOkHttpClient(proxyUrl).use { scoped ->
                    val client = scoped.client
                    var currentUrl = url
                    var hops = 0
                    while (true) {
                        val parsedHttpUrl = currentUrl.toHttpUrlOrNull()
                            ?: throw IllegalArgumentException("Invalid URL")
                        if (!parsedHttpUrl.isHttps) {
                            throw IllegalStateException("Blocked non-HTTPS redirect")
                        }
                        if (hops > 0 && isBlockedRedirectHost(parsedHttpUrl.host)) {
                            throw IllegalStateException("Blocked unsafe redirect target")
                        }

                        val reqBuilder = Request.Builder()
                            .url(parsedHttpUrl)
                            .header("User-Agent", userAgent)
                        val hostLower = parsedHttpUrl.host.lowercase()
                        if (hostLower == "muse.ai" || hostLower.endsWith(".muse.ai")) {
                            reqBuilder.header("Referer", "https://muse.ai/")
                        }
                        // Only send cookies matching the current host (never leak muse.ai cookies cross-origin)
                        if (hostLower == originHost || hostLower == "muse.ai" || hostLower.endsWith(".muse.ai")) {
                            val cookie = cookieProvider(currentUrl)
                            if (!cookie.isNullOrBlank()) {
                                reqBuilder.header("Cookie", cookie)
                            }
                        }

                        val call = client.newCall(reqBuilder.build())
                        activeHttpCalls.add(call)
                        try {
                            call.execute().use { resp ->
                                if (resp.code in setOf(301, 302, 303, 307, 308)) {
                                    val loc = resp.header("Location")
                                        ?: throw IllegalStateException("Redirect missing Location")
                                    val nextHttpUrl = parsedHttpUrl.resolve(loc)
                                        ?: throw IllegalStateException("Invalid redirect Location")
                                    hops += 1
                                    if (hops > MAX_REDIRECT_HOPS) {
                                        throw IllegalStateException("Too many redirects")
                                    }
                                    currentUrl = nextHttpUrl.toString()
                                    return@use
                                }
                                if (!resp.isSuccessful) {
                                    throw IllegalStateException("HTTP ${resp.code}")
                                }
                                val body = resp.body ?: throw IllegalStateException("Empty response body")
                                val serverCd = resp.header("Content-Disposition")
                                val serverMime = resp.header("Content-Type")?.substringBefore(';')?.trim()
                                val bestName = pickBestFileName(serverCd, contentDisposition, currentUrl)
                                val bestMime = serverMime?.takeIf { it.isNotBlank() } ?: declaredMime
                                val expectedTotal = body.contentLength()
                                updateDownloadProgress(dlId, bestName, 0L, expectedTotal)

                                var total = 0L
                                var lastEmitMs = System.currentTimeMillis()
                                BufferedOutputStream(FileOutputStream(tempFile)).use { out ->
                                    body.byteStream().use { input ->
                                        val buf = ByteArray(32 * 1024)
                                        while (true) {
                                            if (destroyed.get()) throw IllegalStateException("Cancelled")
                                            val n = input.read(buf)
                                            if (n <= 0) break
                                            total += n
                                            if (total > MAX_DOWNLOAD_BYTES) {
                                                throw IllegalStateException("File exceeds 300 MB limit")
                                            }
                                            out.write(buf, 0, n)
                                            val nowMs = System.currentTimeMillis()
                                            if (nowMs - lastEmitMs >= 120L) {
                                                lastEmitMs = nowMs
                                                updateDownloadProgress(dlId, bestName, total, expectedTotal)
                                            }
                                        }
                                    }
                                    out.flush()
                                }
                                updateDownloadProgress(dlId, bestName, total, expectedTotal)

                                if (total <= 0L) {
                                    throw IllegalStateException("Downloaded file is empty")
                                }

                                val saved = saveTempFileToPublicStorage(tempFile, bestName, bestMime)
                                postToastSafe(onToast, formatSavedToast(saved, locale))
                                return@execute
                            }
                        } finally {
                            activeHttpCalls.remove(call)
                        }
                    }
                }
            } catch (e: Exception) {
                runCatching { tempFile.delete() }
                if (!destroyed.get()) {
                    postToastSafe(
                        onToast,
                        AppLang.tr(
                            locale,
                            "下载失败：${e.message ?: "网络错误"}",
                            "Download failed: ${e.message ?: "network error"}",
                            "다운로드 실패: ${e.message ?: "네트워크 오류"}",
                            "Ошибка загрузки: ${e.message ?: "ошибка сети"}",
                        ),
                    )
                }
            } finally {
                clearDownloadProgress(dlId)
            }
        }
    }

    /**
     * Registers a blob/data transfer without performing disk I/O on the main thread.
     * The temp file & output stream are lazily opened on [blobExecutor] when chunks arrive.
     */
    fun registerBlobTransfer(
        suggestedFileName: String?,
        declaredMime: String?,
        locale: UiLocale,
        onToast: (String) -> Unit,
    ): String {
        if (destroyed.get()) return ""
        val transferId = UUID.randomUUID().toString()
        activeBlobTransfers[transferId] = BlobTransfer(
            id = transferId,
            suggestedFileName = suggestedFileName,
            declaredMime = declaredMime,
            locale = locale,
            onToast = onToast,
        )
        val display = suggestedFileName?.takeIf { it.isNotBlank() } ?: "media"
        updateDownloadProgress(transferId, display, 0L, -1L)
        postToastSafe(
            onToast,
            AppLang.tr(
                locale,
                "开始保存：$display",
                "Saving: $display",
                "저장 시작: $display",
                "Сохранение: $display",
            ),
        )
        return transferId
    }

    fun appendBlobChunk(transferId: String, base64Chunk: String) {
        if (destroyed.get()) return
        blobExecutor.execute {
            val t = activeBlobTransfers[transferId] ?: return@execute
            t.lastActivityMs = System.currentTimeMillis()
            if (t.failureReason != null) return@execute
            try {
                val bytes = Base64.decode(base64Chunk, Base64.DEFAULT)
                t.bytesWritten += bytes.size
                if (t.bytesWritten > MAX_DOWNLOAD_BYTES) {
                    t.failureReason = "File exceeds 300 MB limit"
                    closeAndDelete(t)
                    return@execute
                }
                val out = t.output ?: run {
                    val f = File(cacheDownloadDir(), "blob_${t.id}.tmp")
                    t.tempFile = f
                    BufferedOutputStream(FileOutputStream(f)).also { t.output = it }
                }
                out.write(bytes)
                updateDownloadProgress(
                    transferId,
                    t.suggestedFileName?.takeIf { it.isNotBlank() } ?: "media",
                    t.bytesWritten,
                    -1L,
                )
            } catch (e: Exception) {
                t.failureReason = e.message ?: "chunk write error"
                closeAndDelete(t)
            }
        }
    }

    fun finishBlobTransfer(
        transferId: String,
        reportedFileName: String?,
        reportedMime: String?,
        locale: UiLocale,
        onToast: (String) -> Unit,
    ) {
        if (destroyed.get()) return
        blobExecutor.execute {
            val t = activeBlobTransfers.remove(transferId) ?: return@execute
            try {
                val priorErr = t.failureReason
                if (priorErr != null) {
                    closeAndDelete(t)
                    postToastSafe(
                        onToast,
                        AppLang.tr(
                            locale,
                            "保存失败：$priorErr",
                            "Save failed: $priorErr",
                            "저장 실패: $priorErr",
                            "Ошибка сохранения: $priorErr",
                        ),
                    )
                    return@execute
                }

                // Propagate flush() errors (e.g. ENOSPC) instead of saving a truncated file
                t.output?.flush()
                t.output?.close()
                t.output = null

                val tempFile = t.tempFile
                if (tempFile == null || t.bytesWritten <= 0L) {
                    runCatching { tempFile?.delete() }
                    postToastSafe(
                        onToast,
                        AppLang.tr(
                            locale,
                            "保存失败：文件内容为空",
                            "Save failed: empty file",
                            "저장 실패: 빈 파일",
                            "Ошибка сохранения: пустой файл",
                        ),
                    )
                    return@execute
                }

                val rawName = reportedFileName?.takeIf { it.isNotBlank() } ?: t.suggestedFileName
                val rawMime = reportedMime?.takeIf { it.isNotBlank() } ?: t.declaredMime
                val saved = saveTempFileToPublicStorage(tempFile, rawName, rawMime)
                postToastSafe(onToast, formatSavedToast(saved, locale))
            } catch (e: Exception) {
                closeAndDelete(t)
                postToastSafe(
                    onToast,
                    AppLang.tr(
                        locale,
                        "保存失败：${e.message ?: "写入出错"}",
                        "Save failed: ${e.message ?: "write error"}",
                        "저장 실패: ${e.message ?: "쓰기 오류"}",
                        "Ошибка сохранения: ${e.message ?: "ошибка записи"}",
                    ),
                )
            } finally {
                clearDownloadProgress(transferId)
            }
        }
    }

    fun failBlobTransfer(
        transferId: String,
        reason: String?,
        locale: UiLocale,
        onToast: (String) -> Unit,
    ) {
        if (destroyed.get()) return
        blobExecutor.execute {
            // Only honor errors for valid, native-initiated transferIds (prevents toast spoofing)
            val t = activeBlobTransfers.remove(transferId) ?: return@execute
            clearDownloadProgress(transferId)
            t.failureReason = reason ?: "failed"
            closeAndDelete(t)
            postToastSafe(
                onToast,
                AppLang.tr(
                    locale,
                    "保存失败：${reason?.takeIf { it.isNotBlank() } ?: "读取文件失败"}",
                    "Save failed: ${reason?.takeIf { it.isNotBlank() } ?: "failed to read media"}",
                    "저장 실패: ${reason?.takeIf { it.isNotBlank() } ?: "파일 읽기 실패"}",
                    "Ошибка сохранения: ${reason?.takeIf { it.isNotBlank() } ?: "не удалось прочитать файл"}",
                ),
            )
        }
    }

    fun cancelAll() {
        destroyed.set(true)
        synchronized(activeDownloadStates) {
            activeDownloadStates.clear()
        }
        for (call in activeHttpCalls.toList()) {
            runCatching { call.cancel() }
        }
        activeHttpCalls.clear()
        runCatching {
            blobExecutor.execute {
                for ((_, t) in activeBlobTransfers) {
                    t.failureReason = "cancelled"
                    closeAndDelete(t)
                }
                activeBlobTransfers.clear()
            }
        }
        runCatching { reaperExecutor.shutdownNow() }
        runCatching { httpExecutor.shutdownNow() }
        runCatching { blobExecutor.shutdown() }
    }

    private fun closeAndDelete(t: BlobTransfer) {
        runCatching { t.output?.close() }
        t.output = null
        runCatching { t.tempFile?.delete() }
        t.tempFile = null
    }

    private fun saveTempFileToPublicStorage(
        tempFile: File,
        rawFileName: String?,
        declaredMime: String?,
    ): SavedMediaResult {
        try {
            val header = ByteArray(16)
            val readLen = FileInputStream(tempFile).use { it.read(header) }.coerceAtLeast(0)
            val headerSlice = if (readLen == header.size) header else header.copyOf(readLen)

            val sniffed = sniffMediaType(headerSlice, declaredMime, rawFileName)
            val finalName = ensureFileNameExtension(rawFileName, sniffed.extension)
            val category = categoryForMime(sniffed.mimeType)

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val (collectionUri, relativeDir) = when (category) {
                    MediaCategory.VIDEO ->
                        MediaStore.Video.Media.EXTERNAL_CONTENT_URI to "${Environment.DIRECTORY_MOVIES}/$SUBFOLDER_NAME"
                    MediaCategory.IMAGE ->
                        MediaStore.Images.Media.EXTERNAL_CONTENT_URI to "${Environment.DIRECTORY_PICTURES}/$SUBFOLDER_NAME"
                    MediaCategory.DOWNLOAD ->
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI to "${Environment.DIRECTORY_DOWNLOADS}/$SUBFOLDER_NAME"
                }

                val storeMime = if (category == MediaCategory.DOWNLOAD) {
                    safeDownloadStoreMime(finalName, sniffed.mimeType)
                } else {
                    sniffed.mimeType
                }

                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, finalName)
                    put(MediaStore.MediaColumns.MIME_TYPE, storeMime)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, relativeDir)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }

                val resolver = context.contentResolver
                val itemUri = runCatching { resolver.insert(collectionUri, values) }.getOrNull()
                    ?: if (category == MediaCategory.DOWNLOAD && storeMime != "application/octet-stream") {
                        values.put(MediaStore.MediaColumns.MIME_TYPE, "application/octet-stream")
                        runCatching { resolver.insert(collectionUri, values) }.getOrNull()
                    } else {
                        null
                    }
                    ?: throw IllegalStateException("MediaStore insert returned null")

                try {
                    resolver.openOutputStream(itemUri)?.use { dest ->
                        FileInputStream(tempFile).use { src ->
                            src.copyTo(dest, bufferSize = 32 * 1024)
                        }
                    } ?: throw IllegalStateException("Cannot open MediaStore output stream")

                    val doneValues = ContentValues().apply {
                        put(MediaStore.MediaColumns.IS_PENDING, 0)
                    }
                    resolver.update(itemUri, doneValues, null, null)
                } catch (e: Exception) {
                    runCatching { resolver.delete(itemUri, null, null) }
                    throw e
                }

                return SavedMediaResult(
                    fileName = finalName,
                    mimeType = sniffed.mimeType,
                    category = category,
                    displayLocation = "$relativeDir/$finalName",
                )
            } else {
                val envType = when (category) {
                    MediaCategory.VIDEO -> Environment.DIRECTORY_MOVIES
                    MediaCategory.IMAGE -> Environment.DIRECTORY_PICTURES
                    MediaCategory.DOWNLOAD -> Environment.DIRECTORY_DOWNLOADS
                }
                val baseDir = context.getExternalFilesDir(envType) ?: context.filesDir
                val targetDir = File(baseDir, SUBFOLDER_NAME).apply { mkdirs() }
                val destFile = uniqueTargetFile(targetDir, finalName)
                FileInputStream(tempFile).use { src ->
                    FileOutputStream(destFile).use { dest ->
                        src.copyTo(dest, bufferSize = 32 * 1024)
                    }
                }
                MediaScannerConnection.scanFile(
                    context,
                    arrayOf(destFile.absolutePath),
                    arrayOf(sniffed.mimeType),
                    null,
                )
                return SavedMediaResult(
                    fileName = destFile.name,
                    mimeType = sniffed.mimeType,
                    category = category,
                    displayLocation = "$envType/$SUBFOLDER_NAME/${destFile.name}",
                )
            }
        } finally {
            runCatching { tempFile.delete() }
        }
    }

    private fun uniqueTargetFile(dir: File, fileName: String): File {
        var candidate = File(dir, fileName)
        if (!candidate.exists()) return candidate
        val dot = fileName.lastIndexOf('.')
        val stem = if (dot > 0) fileName.substring(0, dot) else fileName
        val ext = if (dot > 0) fileName.substring(dot) else ""
        for (i in 1..999) {
            candidate = File(dir, "${stem}_$i$ext")
            if (!candidate.exists()) return candidate
        }
        return File(dir, "${stem}_${System.currentTimeMillis()}$ext")
    }

    companion object {
        private const val SUBFOLDER_NAME = "MuseSwitcher"
        private const val MAX_DOWNLOAD_BYTES = 300L * 1024 * 1024
        private const val MAX_REDIRECT_HOPS = 5
        private const val BLOB_IDLE_TIMEOUT_MS = 60_000L

        fun isBlockedRedirectHost(host: String): Boolean {
            val h = host.trim().lowercase().trim('[', ']')
            if (h.isEmpty() || h == "localhost" || h.endsWith(".localhost") || h.endsWith(".local")) {
                return true
            }
            return runCatching {
                val addr = InetAddress.getByName(h)
                addr.isLoopbackAddress ||
                    addr.isAnyLocalAddress ||
                    addr.isLinkLocalAddress ||
                    addr.isSiteLocalAddress ||
                    addr.isMulticastAddress
            }.getOrDefault(false)
        }

        fun formatSavedToast(saved: SavedMediaResult, locale: UiLocale): String = when (saved.category) {
            MediaCategory.VIDEO, MediaCategory.IMAGE -> AppLang.tr(
                locale,
                "已保存到相册：${saved.displayLocation}",
                "Saved to Gallery: ${saved.displayLocation}",
                "갤러리에 저장됨: ${saved.displayLocation}",
                "Сохранено в Галерею: ${saved.displayLocation}",
            )
            MediaCategory.DOWNLOAD -> AppLang.tr(
                locale,
                "已保存到：${saved.displayLocation}",
                "Saved to: ${saved.displayLocation}",
                "저장됨: ${saved.displayLocation}",
                "Сохранено в: ${saved.displayLocation}",
            )
        }

        fun categoryForMime(mimeType: String): MediaCategory {
            val lower = mimeType.lowercase()
            return when {
                lower.startsWith("video/") -> MediaCategory.VIDEO
                lower.startsWith("image/") -> MediaCategory.IMAGE
                else -> MediaCategory.DOWNLOAD
            }
        }

        /**
         * On Android 10+ MediaStore.Downloads, OEM MediaProviders (e.g. HyperOS/MIUI) may auto-append
         * `.txt` or reject inserts when custom extensions like `.ovpn` / `.lpx` / `.conf` are paired
         * with `text/plain` or non-standard MIME types. Use `application/octet-stream` for non-standard
         * document extensions so the exact filename and extension are preserved.
         */
        fun safeDownloadStoreMime(fileName: String, sniffedMime: String): String {
            val ext = fileName.substringAfterLast('.', "").lowercase()
            return when (ext) {
                "pdf" -> "application/pdf"
                "zip" -> "application/zip"
                "json" -> "application/json"
                "txt", "log" -> "text/plain"
                "csv" -> "text/csv"
                else -> if (sniffedMime.startsWith("audio/")) sniffedMime else "application/octet-stream"
            }
        }

        fun pickBestFileName(
            primaryContentDisposition: String?,
            secondaryContentDisposition: String?,
            url: String?,
        ): String {
            parseFilenameFromContentDisposition(primaryContentDisposition)?.let { return it }
            parseFilenameFromContentDisposition(secondaryContentDisposition)?.let { return it }
            if (!url.isNullOrBlank() && url.startsWith("https://")) {
                val seg = runCatching {
                    URI(url).path?.substringAfterLast('/')?.let { URLDecoder.decode(it, "UTF-8") }
                }.getOrNull()?.trim()
                if (!seg.isNullOrBlank() && seg != "/" && seg.length <= 120) {
                    return sanitizeFileName(seg)
                }
            }
            return "muse_${System.currentTimeMillis()}"
        }

        fun parseFilenameFromContentDisposition(contentDisposition: String?): String? {
            if (contentDisposition.isNullOrBlank()) return null
            val starMatch = Regex("""filename\*\s*=\s*(?:UTF-8|utf-8)?''([^;\r\n]+)""", RegexOption.IGNORE_CASE)
                .find(contentDisposition)
            if (starMatch != null) {
                val decoded = runCatching { URLDecoder.decode(starMatch.groupValues[1].trim(), "UTF-8") }
                    .getOrNull()?.trim()
                if (!decoded.isNullOrBlank()) return sanitizeFileName(decoded)
            }
            val quotedMatch = Regex("""filename\s*=\s*"([^"\r\n]+)"""", RegexOption.IGNORE_CASE)
                .find(contentDisposition)
            if (quotedMatch != null) {
                val name = quotedMatch.groupValues[1].trim()
                if (name.isNotBlank()) return sanitizeFileName(name)
            }
            val bareMatch = Regex("""filename\s*=\s*([^;\r\n]+)""", RegexOption.IGNORE_CASE)
                .find(contentDisposition)
            if (bareMatch != null) {
                val name = bareMatch.groupValues[1].trim().trim('"')
                if (name.isNotBlank()) return sanitizeFileName(name)
            }
            return null
        }

        fun sanitizeFileName(raw: String): String {
            val cleaned = raw
                .replace('\\', '_')
                .replace('/', '_')
                .replace(Regex("[\\u0000-\\u001F:*?\"<>|]"), "_")
                .trim()
                .trim('.')
            return if (cleaned.isBlank()) "muse_${System.currentTimeMillis()}" else cleaned.take(120)
        }

        fun sniffMediaType(
            header: ByteArray,
            declaredMime: String?,
            fileName: String?,
        ): SniffedMedia {
            if (header.size >= 12 &&
                header[4] == 'f'.code.toByte() &&
                header[5] == 't'.code.toByte() &&
                header[6] == 'y'.code.toByte() &&
                header[7] == 'p'.code.toByte()
            ) {
                val brand = String(header, 8, 4, Charsets.US_ASCII)
                return if (brand == "qt  ") {
                    SniffedMedia("video/quicktime", "mov")
                } else {
                    SniffedMedia("video/mp4", "mp4")
                }
            }
            if (header.size >= 4 &&
                header[0] == 0x1A.toByte() &&
                header[1] == 0x45.toByte() &&
                header[2] == 0xDF.toByte() &&
                header[3] == 0xA3.toByte()
            ) {
                return SniffedMedia("video/webm", "webm")
            }
            if (header.size >= 8 &&
                header[0] == 0x89.toByte() &&
                header[1] == 0x50.toByte() &&
                header[2] == 0x4E.toByte() &&
                header[3] == 0x47.toByte()
            ) {
                return SniffedMedia("image/png", "png")
            }
            if (header.size >= 3 &&
                header[0] == 0xFF.toByte() &&
                header[1] == 0xD8.toByte() &&
                header[2] == 0xFF.toByte()
            ) {
                return SniffedMedia("image/jpeg", "jpg")
            }
            if (header.size >= 12 &&
                header[0] == 'R'.code.toByte() &&
                header[1] == 'I'.code.toByte() &&
                header[2] == 'F'.code.toByte() &&
                header[3] == 'F'.code.toByte() &&
                header[8] == 'W'.code.toByte() &&
                header[9] == 'E'.code.toByte() &&
                header[10] == 'B'.code.toByte() &&
                header[11] == 'P'.code.toByte()
            ) {
                return SniffedMedia("image/webp", "webp")
            }
            if (header.size >= 6 &&
                header[0] == 'G'.code.toByte() &&
                header[1] == 'I'.code.toByte() &&
                header[2] == 'F'.code.toByte() &&
                header[3] == '8'.code.toByte()
            ) {
                return SniffedMedia("image/gif", "gif")
            }
            if (header.size >= 4 &&
                header[0] == '%'.code.toByte() &&
                header[1] == 'P'.code.toByte() &&
                header[2] == 'D'.code.toByte() &&
                header[3] == 'F'.code.toByte()
            ) {
                return SniffedMedia("application/pdf", "pdf")
            }

            val cleanMime = declaredMime?.substringBefore(';')?.trim()?.lowercase().orEmpty()
            if (cleanMime.isNotEmpty() &&
                cleanMime != "application/octet-stream" &&
                cleanMime != "binary/octet-stream"
            ) {
                return SniffedMedia(cleanMime, extensionForMime(cleanMime))
            }

            val ext = fileName?.substringAfterLast('.', "")?.lowercase().orEmpty()
            val mimeFromExt = when (ext) {
                "mp4", "m4v" -> "video/mp4"
                "mov" -> "video/quicktime"
                "webm" -> "video/webm"
                "png" -> "image/png"
                "jpg", "jpeg" -> "image/jpeg"
                "webp" -> "image/webp"
                "gif" -> "image/gif"
                "pdf" -> "application/pdf"
                "txt" -> "text/plain"
                "json" -> "application/json"
                "zip" -> "application/zip"
                else -> "application/octet-stream"
            }
            return SniffedMedia(mimeFromExt, ext.takeIf { it.isNotEmpty() && it != "bin" })
        }

        private fun extensionForMime(mime: String): String? = when (mime) {
            "video/mp4" -> "mp4"
            "video/quicktime" -> "mov"
            "video/webm" -> "webm"
            "image/png" -> "png"
            "image/jpeg" -> "jpg"
            "image/webp" -> "webp"
            "image/gif" -> "gif"
            "application/pdf" -> "pdf"
            "text/plain" -> "txt"
            "application/json" -> "json"
            "application/zip" -> "zip"
            else -> null
        }

        fun ensureFileNameExtension(
            rawName: String?,
            sniffedExt: String?,
            fallbackPrefix: String = "muse",
        ): String {
            val base = rawName?.trim()?.takeIf { it.isNotEmpty() }?.let { sanitizeFileName(it) }
                ?: "${fallbackPrefix}_${System.currentTimeMillis()}"
            if (sniffedExt.isNullOrBlank()) return base

            val dot = base.lastIndexOf('.')
            val curExt = if (dot > 0 && dot < base.length - 1) base.substring(dot + 1).lowercase() else ""
            val genericExts = setOf("", "bin", "tmp", "octet-stream", "download")
            val mediaExts = setOf("mp4", "mov", "webm", "png", "jpg", "jpeg", "webp", "gif")

            if (curExt in genericExts) {
                val stem = if (dot > 0) base.substring(0, dot) else base
                return "$stem.$sniffedExt"
            }
            if (sniffedExt in mediaExts && curExt !in mediaExts) {
                val stem = if (dot > 0) base.substring(0, dot) else base
                return "$stem.$sniffedExt"
            }
            return base
        }
    }
}
