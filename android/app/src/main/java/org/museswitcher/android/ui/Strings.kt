package org.museswitcher.android.ui

import java.util.Locale

enum class UiLocale { CHINESE, ENGLISH, KOREAN }

/**
 * Lightweight locale selection for "system" | "zh-CN" | "en-US" | "ko-KR".
 * Unknown system languages use English, as before.
 */
object AppLang {
    fun resolve(languagePref: String, systemLocale: Locale = Locale.getDefault()): UiLocale {
        val language = when (languagePref) {
            "zh-CN", "zh" -> "zh"
            "en-US", "en" -> "en"
            "ko-KR", "ko" -> "ko"
            else -> systemLocale.language
        }
        return when (language.lowercase(Locale.ROOT)) {
            "zh" -> UiLocale.CHINESE
            "ko" -> UiLocale.KOREAN
            else -> UiLocale.ENGLISH
        }
    }

    fun tr(locale: UiLocale, zh: String, en: String, ko: String): String = when (locale) {
        UiLocale.CHINESE -> zh
        UiLocale.ENGLISH -> en
        UiLocale.KOREAN -> ko
    }
}
