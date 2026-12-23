package org.museswitcher.android.ui

import java.util.Locale

/**
 * Lightweight UI locale helper supporting "system" | "zh-CN" | "en-US" | "ko-KR".
 */
object AppLang {
    fun isEnglish(languagePref: String): Boolean = when (languagePref) {
        "en-US", "en" -> true
        "zh-CN", "zh" -> false
        "ko-KR", "ko" -> false
        else -> {
            val lang = Locale.getDefault().language.lowercase(Locale.ROOT)
            when {
                lang.startsWith("zh") -> false
                lang.startsWith("ko") -> false
                else -> true
            }
        }
    }

    fun isKorean(languagePref: String): Boolean = when (languagePref) {
        "ko-KR", "ko" -> true
        "zh-CN", "zh", "en-US", "en" -> false
        else -> Locale.getDefault().language.startsWith("ko", ignoreCase = true)
    }

    fun bi(isEn: Boolean, zh: String, en: String): String = if (isEn) en else zh
}
