package org.museswitcher.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.museswitcher.android.data.AppSettings
import org.museswitcher.android.data.BackupCrypto
import org.museswitcher.android.data.CookieParser
import org.museswitcher.android.data.DEFAULT_QUICK_PROMPTS
import org.museswitcher.android.data.MuseJson
import org.museswitcher.android.data.ReleaseUpdateInfo
import org.museswitcher.android.data.WebDavConfig
import org.museswitcher.android.data.WebDavSync
import org.museswitcher.android.data.localizedFor
import org.museswitcher.android.net.AccountProxyManager
import org.museswitcher.android.ui.AppLang
import org.museswitcher.android.ui.Indonesian
import org.museswitcher.android.ui.UiLocale
import java.util.Locale

class IndonesianTest {
    private val cjkRegex = Regex("[\\u3400-\\u9fff]")

    @Test
    fun tableLoadsWithCompleteEntries() {
        assertTrue(Indonesian.isReady())
        assertTrue(Indonesian.entryCount() >= 230)
    }

    @Test
    fun explicitAndLegacySystemIndonesianResolution() {
        assertEquals(UiLocale.INDONESIAN, AppLang.resolve("id-ID", Locale.US))
        assertEquals(UiLocale.INDONESIAN, AppLang.resolve("id", Locale.CHINA))
        assertEquals(UiLocale.INDONESIAN, AppLang.resolve("in", Locale.US))
        assertEquals(UiLocale.INDONESIAN, AppLang.resolve("system", Locale("id", "ID")))
        assertEquals(UiLocale.INDONESIAN, AppLang.resolve("system", Locale("in", "ID")))
        assertFalse(AppLang.isChinese(UiLocale.INDONESIAN))
    }

    @Test
    fun translatesExactStringsAndValidationErrors() {
        val cookieMessage = runCatching { CookieParser.parseCookieInput("", UiLocale.INDONESIAN) }
            .exceptionOrNull()?.message.orEmpty()
        assertTrue(cookieMessage.isNotEmpty())
        assertFalse(cjkRegex.containsMatchIn(cookieMessage))

        val proxyMessage = runCatching { AccountProxyManager.parseProxySpec("ftp://127.0.0.1:21", UiLocale.INDONESIAN) }
            .exceptionOrNull()?.message.orEmpty()
        assertTrue(proxyMessage.lowercase().contains("proxy"))
        assertFalse(cjkRegex.containsMatchIn(proxyMessage))

        val decryptMessage = runCatching { BackupCrypto.decryptEnvelopeBytes(byteArrayOf(), "", UiLocale.INDONESIAN) }
            .exceptionOrNull()?.message.orEmpty()
        assertTrue(decryptMessage.lowercase().contains("dekripsi"))
        assertFalse(cjkRegex.containsMatchIn(decryptMessage))

        val webDavMessage = runCatching { WebDavSync.resolveRemoteUrl(WebDavConfig(), UiLocale.INDONESIAN) }
            .exceptionOrNull()?.message.orEmpty()
        assertTrue(webDavMessage.contains("WebDAV"))
        assertFalse(cjkRegex.containsMatchIn(webDavMessage))

        val translated = AppLang.tr(
            UiLocale.INDONESIAN,
            "已开启后台通知提醒",
            "Background notifications enabled",
            "",
            ""
        )
        assertFalse(cjkRegex.containsMatchIn(translated))
        assertFalse(translated == "已开启后台通知提醒")
    }

    @Test
    fun preservesSpecialRegexCharactersInInterpolatedValues() {
        val name = "Muse $1\\$&test"
        val out = AppLang.tr(
            UiLocale.INDONESIAN,
            "确认删除「$name」及其独立 WebView 登录数据？此操作不可撤销。",
            "Delete $name?",
            "",
            ""
        )
        assertTrue(out.contains(name))
        assertFalse(cjkRegex.containsMatchIn(out))

        val translated = Indonesian.translateOnly("已自动批准：$name")
        assertNotNull(translated)
        assertTrue(translated!!.contains(name))
    }

    @Test
    fun unmatchedStringFallsBackToEnglishNeverRawChinese() {
        assertEquals("Fallback English", Indonesian.translate("未收录测试短语XYZ123", "Fallback English"))
        assertNull(Indonesian.translateOnly("未收录测试短语XYZ123"))
    }

    @Test
    fun persistsIndonesianPreferenceRoundTrip() {
        val encoded = MuseJson.encodeToString(AppSettings.serializer(), AppSettings(language = "id-ID"))
        val decoded = MuseJson.decodeFromString(AppSettings.serializer(), encoded)
        assertEquals("id-ID", decoded.language)
        assertEquals(UiLocale.INDONESIAN, AppLang.resolve(decoded.language, Locale.US))
    }

    @Test
    fun localizesOnlyUnmodifiedQuickPromptsAndReleaseNotes() {
        val builtIn = DEFAULT_QUICK_PROMPTS.first()
        val localized = builtIn.localizedFor(UiLocale.INDONESIAN)
        assertFalse(cjkRegex.containsMatchIn(localized.label))
        assertTrue(localized.content.contains("3-5"))

        val customized = builtIn.copy(content = "Custom prompt")
        assertEquals(customized, customized.localizedFor(UiLocale.INDONESIAN))

        val release = ReleaseUpdateInfo(
            tagName = "v1.9.13",
            version = "1.9.13",
            releaseNotesZh = "修复",
            releaseNotesEn = "Fixed proxy",
            releaseNotesId = "Perbaikan proxy",
            htmlUrl = "",
            apkDownloadUrl = null,
            apkSha256 = null,
            apkSha256Url = null,
            hasUpdate = true
        )
        assertEquals("Perbaikan proxy", release.notesFor(UiLocale.INDONESIAN))

        val withoutId = release.copy(releaseNotesId = "")
        assertEquals("Fixed proxy", withoutId.notesFor(UiLocale.INDONESIAN))
    }
}
