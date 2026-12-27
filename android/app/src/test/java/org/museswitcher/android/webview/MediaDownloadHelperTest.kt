package org.museswitcher.android.webview

import org.junit.Assert.assertEquals
import org.junit.Test

class MediaDownloadHelperTest {

    @Test
    fun sniffMp4AndFixBinExtension() {
        val mp4Header = byteArrayOf(
            0x00, 0x00, 0x00, 0x18,
            'f'.code.toByte(), 't'.code.toByte(), 'y'.code.toByte(), 'p'.code.toByte(),
            'i'.code.toByte(), 's'.code.toByte(), 'o'.code.toByte(), 'm'.code.toByte(),
            0x00, 0x00, 0x02, 0x00,
        )
        val sniffed = MediaDownloadHelper.sniffMediaType(mp4Header, "application/octet-stream", "downloadfile.bin")
        assertEquals("video/mp4", sniffed.mimeType)
        assertEquals("mp4", sniffed.extension)
        assertEquals(MediaCategory.VIDEO, MediaDownloadHelper.categoryForMime(sniffed.mimeType))
        assertEquals("downloadfile.mp4", MediaDownloadHelper.ensureFileNameExtension("downloadfile.bin", sniffed.extension))
    }

    @Test
    fun sniffWebpAndPngAndJpeg() {
        val webpHeader = "RIFF\u0000\u0000\u0000\u0000WEBP".toByteArray(Charsets.US_ASCII)
        val sniffedWebp = MediaDownloadHelper.sniffMediaType(webpHeader, null, "image")
        assertEquals("image/webp", sniffedWebp.mimeType)
        assertEquals("image.webp", MediaDownloadHelper.ensureFileNameExtension("image", sniffedWebp.extension))
        assertEquals(MediaCategory.IMAGE, MediaDownloadHelper.categoryForMime(sniffedWebp.mimeType))

        val pngHeader = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
        assertEquals("image/png", MediaDownloadHelper.sniffMediaType(pngHeader, "application/octet-stream", null).mimeType)

        val jpgHeader = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte())
        assertEquals("image/jpeg", MediaDownloadHelper.sniffMediaType(jpgHeader, null, null).mimeType)
    }

    @Test
    fun parseContentDispositionSupportsRfc5987Chinese() {
        val cd = "attachment; filename=\"fallback.mp4\"; filename*=UTF-8''%E6%B5%8B%E8%AF%95%E8%A7%86%E9%A2%91.mp4"
        assertEquals("测试视频.mp4", MediaDownloadHelper.parseFilenameFromContentDisposition(cd))
    }

    @Test
    fun sanitizeStripsPathTraversalAndIllegalChars() {
        assertEquals("_.._evil_video.mp4", MediaDownloadHelper.sanitizeFileName("../../evil:video.mp4"))
    }

    @Test
    fun safeDownloadStoreMimePreservesCustomExtensions() {
        val ovpnHeader = "client\ndev tun\nproto tcp\n".toByteArray(Charsets.UTF_8)
        val sniffed = MediaDownloadHelper.sniffMediaType(ovpnHeader, "text/plain", "JP-01-laud-6f4d.ovpn")
        val finalName = MediaDownloadHelper.ensureFileNameExtension("JP-01-laud-6f4d.ovpn", sniffed.extension)
        assertEquals("JP-01-laud-6f4d.ovpn", finalName)
        assertEquals(MediaCategory.DOWNLOAD, MediaDownloadHelper.categoryForMime(sniffed.mimeType))
        assertEquals("application/octet-stream", MediaDownloadHelper.safeDownloadStoreMime(finalName, sniffed.mimeType))
        assertEquals("application/octet-stream", MediaDownloadHelper.safeDownloadStoreMime("script.js", "text/javascript"))
        assertEquals("application/octet-stream", MediaDownloadHelper.safeDownloadStoreMime("plugin.lpx", "text/plain"))
        assertEquals("application/pdf", MediaDownloadHelper.safeDownloadStoreMime("report.pdf", "application/pdf"))
    }
}
