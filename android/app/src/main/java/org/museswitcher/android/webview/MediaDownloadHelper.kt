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
import okhttp3.Request
import org.museswitcher.android.net.AccountProxyManager
import org.museswitcher.android.ui.AppLang
import org.museswitcher.android.ui.UiLocale
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.OutputStream
import java.net.URI
import java.net.URLDecoder
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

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

/**
 * Handles WebView downloads on Android:
 * - Supports `https://` via OkHttp routed through the account's active proxy + cookies
 * - Supports `blob:` and `data:` downloads via chunked JS-to-native streaming (no OOM / Binder limits)
 * - Sniffs real media magic bytes and saves videos/images directly into Android MediaStore
 *   (`Movies/MuseSwitcher` / `Pictures/MuseSwitcher`) so they immediately appear in the phone Gallery.
 */
class MediaDownloadHelper(
    private val context: Context,
    private val proxyManager: AccountProxyManager,
) {
    private data class BlobTransfer(
        val id: String,
        val tempFile: File,
        val output: OutputStream,
        val suggestedFileName: String?,
        val declaredMime: String?,
        var bytesWritten: Long = 0L,
        var failed: Boolean = false,
    )

    private val mainHandler = Handler(Looper.getMainLooper())
    private val httpExecutor = Executors.newCachedThreadPool { r ->
        Thread(r, "muse-dl-http").apply { isDaemon = true }
    }
    private val blobExecutor = Executors.newSingleThreadExecutor { r ->
        Thread(r, "muse-dl-blob").apply { isDaemon = true }
    }
    private val activeBlobTransfers = ConcurrentHashMap<String, BlobTransfer>()

    private fun cacheDownloadDir(): File =
        File(context.cacheDir, "downloads").apply { mkdirs() }

    fun downloadHttpsUrl(
        url: String,
        proxyUrl: String?,
        cookieHeader: String?,
        userAgent: String,
        contentDisposition: String?,
        declaredMime: String?,
        locale: UiLocale,
        onToast: (String) -> Unit,
    ) {
        val initialName = pickBestFileName(contentDisposition, null, url)
        mainHandler.post {
            onToast(
                AppLang.tr(
                    locale,
                    "开始下载：$initialName",
                    "Download started: $initialName",
                    "다운로드 시작: $initialName",
                )
            )
        }

        httpExecutor.execute {
            val tempFile = File(cacheDownloadDir(), "http_${UUID.randomUUID()}.tmp")
            try {
                val client = proxyManager.buildOkHttpClient(proxyUrl)
                val reqBuilder = Request.Builder()
                    .url(url)
                    .header("User-Agent", userAgent)
                    .header("Referer", "https://muse.ai/")
                if (!cookieHeader.isNullOrBlank()) {
                    reqBuilder.header("Cookie", cookieHeader)
                }

                client.newCall(reqBuilder.build()).execute().use { resp ->
                    if (!resp.isSuccessful) {
                        throw IllegalStateException("HTTP ${resp.code}")
                    }
                    val body = resp.body ?: throw IllegalStateException("Empty response body")
                    val serverCd = resp.header("Content-Disposition")
                    val serverMime = resp.header("Content-Type")?.substringBefore(';')?.trim()
                    val bestName = pickBestFileName(serverCd, contentDisposition, url)
                    val bestMime = serverMime?.takeIf { it.isNotBlank() } ?: declaredMime

                    var total = 0L
                    BufferedOutputStream(FileOutputStream(tempFile)).use { out ->
                        body.byteStream().use { input ->
                            val buf = ByteArray(32 * 1024)
                            while (true) {
                                val n = input.read(buf)
                                if (n <= 0) break
                                total += n
                                if (total > MAX_DOWNLOAD_BYTES) {
                                    throw IllegalStateException("File exceeds 300 MB limit")
                                }
                                out.write(buf, 0, n)
                            }
                        }
                    }

                    if (total <= 0L) {
                        throw IllegalStateException("Downloaded file is empty")
                    }

                    val saved = saveTempFileToPublicStorage(tempFile, bestName, bestMime)
                    mainHandler.post {
                        onToast(formatSavedToast(saved, locale))
                    }
                }
            } catch (e: Exception) {
                runCatching { tempFile.delete() }
                mainHandler.post {
                    onToast(
                        AppLang.tr(
                            locale,
                            "下载失败：${e.message ?: "网络错误"}",
                            "Download failed: ${e.message ?: "network error"}",
                            "다운로드 실패: ${e.message ?: "네트워크 오류"}",
                        )
                    )
                }
            }
        }
    }

    fun registerBlobTransfer(
        suggestedFileName: String?,
        declaredMime: String?,
        locale: UiLocale,
        onToast: (String) -> Unit,
    ): String {
        val transferId = UUID.randomUUID().toString()
        val tempFile = File(cacheDownloadDir(), "blob_$transferId.tmp")
        val out = BufferedOutputStream(FileOutputStream(tempFile))
        activeBlobTransfers[transferId] = BlobTransfer(
            id = transferId,
            tempFile = tempFile,
            output = out,
            suggestedFileName = suggestedFileName,
            declaredMime = declaredMime,
        )
        val display = suggestedFileName?.takeIf { it.isNotBlank() } ?: "media"
        mainHandler.post {
            onToast(
                AppLang.tr(
                    locale,
                    "开始保存：$display",
                    "Saving: $display",
                    "저장 시작: $display",
                )
            )
        }
        return transferId
    }

    fun appendBlobChunk(transferId: String, base64Chunk: String) {
        blobExecutor.execute {
            val t = activeBlobTransfers[transferId] ?: return@execute
            if (t.failed) return@execute
            try {
                val bytes = Base64.decode(base64Chunk, Base64.DEFAULT)
                t.bytesWritten += bytes.size
                if (t.bytesWritten > MAX_DOWNLOAD_BYTES) {
                    t.failed = true
                    closeAndDelete(t)
                    activeBlobTransfers.remove(transferId)
                    return@execute
                }
                t.output.write(bytes)
            } catch (_: Exception) {
                t.failed = true
                closeAndDelete(t)
                activeBlobTransfers.remove(transferId)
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
        blobExecutor.execute {
            val t = activeBlobTransfers.remove(transferId) ?: return@execute
            try {
                runCatching { t.output.flush() }
                runCatching { t.output.close() }
                if (t.failed || t.bytesWritten <= 0L) {
                    runCatching { t.tempFile.delete() }
                    mainHandler.post {
                        onToast(
                            AppLang.tr(
                                locale,
                                "保存失败：文件内容为空",
                                "Save failed: empty file",
                                "저장 실패: 빈 파일",
                            )
                        )
                    }
                    return@execute
                }

                val rawName = reportedFileName?.takeIf { it.isNotBlank() } ?: t.suggestedFileName
                val rawMime = reportedMime?.takeIf { it.isNotBlank() } ?: t.declaredMime
                val saved = saveTempFileToPublicStorage(t.tempFile, rawName, rawMime)
                mainHandler.post {
                    onToast(formatSavedToast(saved, locale))
                }
            } catch (e: Exception) {
                runCatching { t.tempFile.delete() }
                mainHandler.post {
                    onToast(
                        AppLang.tr(
                            locale,
                            "保存失败：${e.message ?: "写入出错"}",
                            "Save failed: ${e.message ?: "write error"}",
                            "저장 실패: ${e.message ?: "쓰기 오류"}",
                        )
                    )
                }
            }
        }
    }

    fun failBlobTransfer(
        transferId: String,
        reason: String?,
        locale: UiLocale,
        onToast: (String) -> Unit,
    ) {
        blobExecutor.execute {
            val t = activeBlobTransfers.remove(transferId)
            if (t != null) {
                t.failed = true
                closeAndDelete(t)
            }
            mainHandler.post {
                onToast(
                    AppLang.tr(
                        locale,
                        "保存失败：${reason?.takeIf { it.isNotBlank() } ?: "读取文件失败"}",
                        "Save failed: ${reason?.takeIf { it.isNotBlank() } ?: "failed to read media"}",
                        "저장 실패: ${reason?.takeIf { it.isNotBlank() } ?: "파일 읽기 실패"}",
                    )
                )
            }
        }
    }

    fun cancelAll() {
        blobExecutor.execute {
            for ((_, t) in activeBlobTransfers) {
                t.failed = true
                closeAndDelete(t)
            }
            activeBlobTransfers.clear()
        }
    }

    private fun closeAndDelete(t: BlobTransfer) {
        runCatching { t.output.close() }
        runCatching { t.tempFile.delete() }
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

                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, finalName)
                    put(MediaStore.MediaColumns.MIME_TYPE, sniffed.mimeType)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, relativeDir)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }

                val resolver = context.contentResolver
                val itemUri = resolver.insert(collectionUri, values)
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

        fun formatSavedToast(saved: SavedMediaResult, locale: UiLocale): String = when (saved.category) {
            MediaCategory.VIDEO, MediaCategory.IMAGE -> AppLang.tr(
                locale,
                "已保存到相册：${saved.displayLocation}",
                "Saved to Gallery: ${saved.displayLocation}",
                "갤러리에 저장됨: ${saved.displayLocation}",
            )
            MediaCategory.DOWNLOAD -> AppLang.tr(
                locale,
                "已保存到：${saved.displayLocation}",
                "Saved to: ${saved.displayLocation}",
                "저장됨: ${saved.displayLocation}",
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
            // RFC 5987: filename*=UTF-8''encoded-name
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
            // 1. Magic-byte sniffing (most reliable, immune to application/octet-stream)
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

            // 2. Non-generic declared MIME
            val cleanMime = declaredMime?.substringBefore(';')?.trim()?.lowercase().orEmpty()
            if (cleanMime.isNotEmpty() &&
                cleanMime != "application/octet-stream" &&
                cleanMime != "binary/octet-stream"
            ) {
                return SniffedMedia(cleanMime, extensionForMime(cleanMime))
            }

            // 3. Infer from filename extension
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
            // If magic bytes proved a known media format and current ext is not a matching media ext, replace it
            if (sniffedExt in mediaExts && curExt !in mediaExts) {
                val stem = if (dot > 0) base.substring(0, dot) else base
                return "$stem.$sniffedExt"
            }
            return base
        }
    }
}
