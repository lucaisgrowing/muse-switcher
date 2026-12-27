package org.museswitcher.android.ui

import java.util.Locale

enum class UiLocale { CHINESE, ENGLISH, KOREAN, RUSSIAN }

/**
 * Lightweight locale selection for "system" | "zh-CN" | "en-US" | "ko-KR" | "ru-RU".
 * Unknown system languages use English, as before.
 */
object AppLang {
    fun resolve(languagePref: String, systemLocale: Locale = Locale.getDefault()): UiLocale {
        val language = when (languagePref) {
            "zh-CN", "zh" -> "zh"
            "en-US", "en" -> "en"
            "ko-KR", "ko" -> "ko"
            "ru-RU", "ru" -> "ru"
            else -> systemLocale.language
        }
        return when (language.lowercase(Locale.ROOT)) {
            "zh" -> UiLocale.CHINESE
            "ko" -> UiLocale.KOREAN
            "ru" -> UiLocale.RUSSIAN
            else -> UiLocale.ENGLISH
        }
    }

    fun tr(locale: UiLocale, zh: String, en: String, ko: String, ru: String): String = when (locale) {
        UiLocale.CHINESE -> zh
        UiLocale.ENGLISH -> en
        UiLocale.KOREAN -> ko
        UiLocale.RUSSIAN -> ru
    }
}
