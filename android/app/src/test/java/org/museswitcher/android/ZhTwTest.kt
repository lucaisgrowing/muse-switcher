package org.museswitcher.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.museswitcher.android.data.AppSettings
import org.museswitcher.android.data.DEFAULT_QUICK_PROMPTS
import org.museswitcher.android.data.MuseJson
import org.museswitcher.android.data.ReleaseUpdateInfo
import org.museswitcher.android.data.localizedFor
import org.museswitcher.android.ui.AppLang
import org.museswitcher.android.ui.UiLocale
import org.museswitcher.android.ui.ZhTw
import java.util.Locale

class ZhTwTest {
    @Test
    fun convertsWithTaiwanTermsAndMatchesTheDesktopTable() {
        // Same expectations as src/tests/i18n-zh-tw.test.ts (one shared table).
        assertEquals("暫無 Muse 帳號。", ZhTw.convert("暂无 Muse 账号。"))
        assertEquals("檢查更新", ZhTw.convert("检查更新"))
        assertEquals("預設連接埠", ZhTw.convert("默认端口"))
        assertEquals("登入或匯入 Muse 帳號", ZhTw.convert("登录或导入 Muse 账号"))
        assertEquals("加密備份與 WebDAV 同步", ZhTw.convert("加密备份与 WebDAV 同步"))
        assertEquals("本週影片額度已用完，請7天後重試", ZhTw.convert("本周视频额度已用完，请7天后重试"))
        assertEquals("Muse Switcher v1.9.11", ZhTw.convert("Muse Switcher v1.9.11"))
        assertEquals("", ZhTw.convert(""))
        assertEquals("已刪除帳號「今天\$&」", ZhTw.convert("已删除账号「今天\$&」"))
    }

    @Test
    fun resolvesTraditionalChineseFromPreferenceAndSystemLocale() {
        assertEquals(UiLocale.TRADITIONAL_CHINESE, AppLang.resolve("zh-TW", Locale.US))
        assertEquals(UiLocale.TRADITIONAL_CHINESE, AppLang.resolve("system", Locale.TAIWAN))
        assertEquals(UiLocale.TRADITIONAL_CHINESE, AppLang.resolve("system", Locale("zh", "HK")))
        assertEquals(UiLocale.TRADITIONAL_CHINESE, AppLang.resolve("system", Locale("zh", "MO")))
        assertEquals(UiLocale.TRADITIONAL_CHINESE, AppLang.resolve("system", Locale.forLanguageTag("zh-Hant")))
        assertEquals(UiLocale.TRADITIONAL_CHINESE, AppLang.resolve("system", Locale.forLanguageTag("zh-Hant-CN")))
        assertEquals(UiLocale.CHINESE, AppLang.resolve("system", Locale.CHINA))
        assertEquals(UiLocale.CHINESE, AppLang.resolve("system", Locale.forLanguageTag("zh-Hans-HK")))
        assertEquals(UiLocale.CHINESE, AppLang.resolve("system", Locale("zh", "SG")))
        assertEquals(UiLocale.CHINESE, AppLang.resolve("zh-CN", Locale.TAIWAN))
        assertTrue(AppLang.isChinese(UiLocale.TRADITIONAL_CHINESE))
        assertFalse(AppLang.isChinese(UiLocale.ENGLISH))
    }

    @Test
    fun trConvertsTheSimplifiedArgumentAndKeepsInterpolatedValues() {
        val alias = "Muse 1"
        val tw = AppLang.tr(UiLocale.TRADITIONAL_CHINESE, "账号 $alias", "Account $alias", "계정 $alias", "Аккаунт $alias")
        assertEquals("帳號 Muse 1", tw)
        assertEquals("账号 Muse 1", AppLang.tr(UiLocale.CHINESE, "账号 $alias", "Account $alias", "계정 $alias", "Аккаунт $alias"))
    }

    @Test
    fun persistsTraditionalChinesePreferenceRoundTrip() {
        val encoded = MuseJson.encodeToString(AppSettings.serializer(), AppSettings(language = "zh-TW"))
        val decoded = MuseJson.decodeFromString(AppSettings.serializer(), encoded)
        assertEquals("zh-TW", decoded.language)
        assertEquals(UiLocale.TRADITIONAL_CHINESE, AppLang.resolve(decoded.language, Locale.US))
    }

    @Test
    fun builtInPromptsAreConvertedAndAskForTraditionalChinese() {
        val translate = DEFAULT_QUICK_PROMPTS.first { it.id == "qp-translate" }.localizedFor(UiLocale.TRADITIONAL_CHINESE)
        assertTrue(translate.content, translate.content.contains("繁體中文"))
        assertFalse(translate.content, translate.content.contains("簡體") || translate.content.contains("简体"))
        val summary = DEFAULT_QUICK_PROMPTS.first { it.id == "qp-summary" }.localizedFor(UiLocale.TRADITIONAL_CHINESE)
        assertEquals("請把以上內容提煉成 3-5 條核心結論和下一步行動項。", summary.content)
        val customized = DEFAULT_QUICK_PROMPTS.first().copy(content = "我的自定义内容")
        assertEquals(customized, customized.localizedFor(UiLocale.TRADITIONAL_CHINESE))
        // UI labels never get the Simplified→Traditional prompt rewrite.
        assertEquals("簡體中文", ZhTw.convert("简体中文"))
    }

    @Test
    fun releaseNotesUseConvertedChineseForTraditional() {
        val info = ReleaseUpdateInfo(
            tagName = "v1.9.12", version = "1.9.12",
            releaseNotesZh = "[修复] 修复账号代理", releaseNotesEn = "[Fixed] Account proxy",
            htmlUrl = "", apkDownloadUrl = null, apkSha256 = null, apkSha256Url = null, hasUpdate = true,
        )
        assertEquals("[修復] 修復帳號代理", info.notesFor(UiLocale.TRADITIONAL_CHINESE))
        assertEquals("[修复] 修复账号代理", info.notesFor(UiLocale.CHINESE))
        assertEquals("[Fixed] Account proxy", info.notesFor(UiLocale.ENGLISH))
        assertEquals("[Fixed] Account proxy", info.notesFor(UiLocale.KOREAN))
    }
}
