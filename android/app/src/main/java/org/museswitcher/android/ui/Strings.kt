package org.museswitcher.android.ui

import java.util.Locale

/**
 * Lightweight bilingual helper supporting "system" | "zh-CN" | "en-US".
 */
object AppLang {
    fun isEnglish(languagePref: String): Boolean = when (languagePref) {
        "en-US", "en" -> true
        "zh-CN", "zh" -> false
        else -> !Locale.getDefault().language.startsWith("zh", ignoreCase = true)
    }

    fun bi(isEn: Boolean, zh: String, en: String): String = if (isEn) en else zh
}
