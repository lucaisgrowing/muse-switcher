package org.museswitcher.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.museswitcher.android.data.BackupCrypto
import org.museswitcher.android.data.CookieParser
import org.museswitcher.android.data.DEFAULT_QUICK_PROMPTS
import org.museswitcher.android.data.localizedFor
import org.museswitcher.android.data.WebDavConfig
import org.museswitcher.android.data.WebDavSync
import org.museswitcher.android.net.AccountProxyManager
import org.museswitcher.android.ui.AppLang
import org.museswitcher.android.ui.UiLocale
import java.util.Locale

class AppLangTest {
    @Test
    fun explicitLanguageOverridesDeviceLanguage() {
        assertEquals(UiLocale.KOREAN, AppLang.resolve("ko-KR", Locale.US))
        assertEquals(UiLocale.KOREAN, AppLang.resolve("ko", Locale.CHINA))
        assertEquals(UiLocale.CHINESE, AppLang.resolve("zh-CN", Locale.KOREA))
        assertEquals(UiLocale.ENGLISH, AppLang.resolve("en-US", Locale.KOREA))
    }

    @Test
    fun systemLanguageFollowsDeviceAndUnknownFallsBackToEnglish() {
        assertEquals(UiLocale.KOREAN, AppLang.resolve("system", Locale.KOREA))
        assertEquals(UiLocale.CHINESE, AppLang.resolve("system", Locale.CHINA))
        assertEquals(UiLocale.ENGLISH, AppLang.resolve("system", Locale.US))
        assertEquals(UiLocale.ENGLISH, AppLang.resolve("system", Locale.JAPAN))
    }

    @Test
    fun selectsThreeDistinctTranslationsAndPreservesInterpolatedValues() {
        val alias = "Muse 1"
        fun label(pref: String, device: Locale) =
            AppLang.tr(AppLang.resolve(pref, device), "账号 $alias", "Account $alias", "계정 $alias")
        assertEquals("계정 Muse 1", label("ko-KR", Locale.CHINA))
        assertEquals("계정 Muse 1", label("system", Locale.KOREA))
        assertEquals("账号 Muse 1", label("zh-CN", Locale.KOREA))
        assertEquals("Account Muse 1", label("en-US", Locale.KOREA))
    }

    @Test
    fun localizesOnlyUnmodifiedBuiltInQuickPrompts() {
        val builtIn = DEFAULT_QUICK_PROMPTS.first()
        val korean = builtIn.localizedFor(UiLocale.KOREAN)
        assertEquals(builtIn.id, korean.id)
        assertEquals("핵심 요약", korean.label)
        assertTrue(korean.content.contains("3~5개"))
        assertEquals(builtIn, builtIn.localizedFor(UiLocale.ENGLISH))
        val customized = builtIn.copy(content = "My custom text")
        assertEquals(customized, customized.localizedFor(UiLocale.KOREAN))
    }

    @Test
    fun localizesValidationErrorsToSelectedLanguage() {
        fun message(block: () -> Unit) = runCatching(block).exceptionOrNull()?.message.orEmpty()
        assertEquals("쿠키 내용이 비어 있습니다", message { CookieParser.parseCookieInput("", UiLocale.KOREAN) })
        assertEquals("Cookie contents are empty", message { CookieParser.parseCookieInput("", UiLocale.ENGLISH) })
        assertEquals("Cookie 内容为空", message { CookieParser.parseCookieInput("", UiLocale.CHINESE) })
        assertTrue(message { AccountProxyManager.parseProxySpec("ftp://127.0.0.1:21", UiLocale.KOREAN) }.contains("프록시"))
        assertTrue(message { BackupCrypto.decryptEnvelopeBytes(byteArrayOf(), "", UiLocale.KOREAN) }.contains("복호화"))
        assertTrue(message { WebDavSync.resolveRemoteUrl(WebDavConfig(), UiLocale.KOREAN) }.contains("서버 URL"))
    }
}
