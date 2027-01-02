package org.museswitcher.android.data

import org.museswitcher.android.ui.UiLocale
import org.museswitcher.android.ui.ZhTw

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNames

val MuseJson = Json {
    ignoreUnknownKeys = true
    encodeDefaults = true
    prettyPrint = false
    coerceInputValues = true
}

@Serializable
data class QuotaInfo(
    val usedPercent: Int? = null,
    val remainingPercent: Int? = null,
    val resetText: String? = null,
    val planName: String? = null,
    val extraRemainingPercent: Int? = null,
    val updatedAtMs: Long = 0L,
    /** When Muse resets the quota (epoch ms), from the active quota probe. */
    val resetsAtMs: Long? = null,
)

@Serializable
data class AccountRecord(
    val id: String,
    val alias: String,
    val email: String? = null,
    val note: String = "",
    val tags: List<String> = emptyList(),
    val pinned: Boolean = false,
    val timezone: String? = null,
    val proxyUrl: String? = null,
    val avatarColor: String = "#0064E0",
    val createdAtMs: Long = System.currentTimeMillis(),
    val authState: String = "unknown", // "authenticated" | "ok" | "logged_out" | "unknown"
    val botState: String = "idle", // "idle" | "working" | "needs_auth"
    val quota: QuotaInfo? = null,
    val cookieExpiryMs: Long? = null,
) {
    /** Stable, filesystem-safe AndroidX WebView ProfileStore key */
    fun profileName(): String {
        val clean = id.replace(Regex("[^a-zA-Z0-9_-]"), "_")
        return "muse_acc_$clean"
    }
}

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class QuickPromptRecord(
    val id: String,
    val label: String,
    @JsonNames("text") val content: String = "",
)

val DEFAULT_QUICK_PROMPTS = listOf(
    QuickPromptRecord(
        id = "qp-summary",
        label = "总结要点 / Summarize",
        content = "请把以上内容提炼成 3-5 条核心结论和下一步行动项。",
    ),
    QuickPromptRecord(
        id = "qp-polish",
        label = "润色表达 / Polish",
        content = "请帮我把下面这段文字改写得更清晰、自然、简洁：",
    ),
    QuickPromptRecord(
        id = "qp-translate",
        label = "中英互译 / Translate",
        content = "请将以下内容自然地道地翻译成英文（若为英文则译为简体中文）：",
    ),
    QuickPromptRecord(
        id = "qp-review",
        label = "代码审查 / Code Review",
        content = "请以资深工程师视角审查以下方案或代码，只列出高优先级风险和最小改动建议：",
    ),
)

// Translate only the unchanged built-in prompts for Korean, Russian and Traditional Chinese UI. User-created or
// imported customized prompts remain exactly as stored, and backups stay portable.
fun QuickPromptRecord.localizedFor(locale: UiLocale): QuickPromptRecord {
    if (this !in DEFAULT_QUICK_PROMPTS) return this
    return when (locale) {
        UiLocale.KOREAN -> when (id) {
            "qp-summary" -> copy(
                label = "핵심 요약",
                content = "위 내용을 3~5개의 핵심 결론과 다음 단계의 실행 항목으로 정리해 주세요.",
            )
            "qp-polish" -> copy(
                label = "문장 다듬기",
                content = "아래 글을 더 명확하고 자연스럽고 간결하게 다듬어 주세요.",
            )
            "qp-translate" -> copy(
                label = "한영 번역",
                content = "다음 내용을 자연스러운 영어로 번역해 주세요. 영어로 작성된 내용은 한국어로 번역해 주세요.",
            )
            "qp-review" -> copy(
                label = "코드 검토",
                content = "숙련된 엔지니어의 관점으로 아래 설계 또는 코드를 검토하고, 우선순위가 높은 위험과 최소한의 수정 사항만 알려 주세요.",
            )
            else -> this
        }
        UiLocale.RUSSIAN -> when (id) {
            "qp-summary" -> copy(
                label = "Краткие итоги",
                content = "Собери из текста выше 3–5 главных выводов и следующих шагов.",
            )
            "qp-polish" -> copy(
                label = "Улучшить текст",
                content = "Перепиши текст ниже так, чтобы он стал яснее, естественнее и лаконичнее:",
            )
            "qp-translate" -> copy(
                label = "Перевод RU/EN",
                content = "Переведи следующий текст на естественный английский (а если он на английском — на русский):",
            )
            "qp-review" -> copy(
                label = "Код-ревью",
                content = "Проверь это решение или код как старший инженер и укажи только критичные риски и минимальные правки:",
            )
            else -> this
        }
        UiLocale.TRADITIONAL_CHINESE -> copy(label = ZhTw.convert(label), content = ZhTw.convertPrompt(content))
        UiLocale.INDONESIAN -> when (id) {
            "qp-summary" -> copy(
                label = "Ringkasan Poin",
                content = "Ringkas isi di atas menjadi 3-5 kesimpulan utama dan langkah tindak lanjut.",
            )
            "qp-polish" -> copy(
                label = "Rapikan Kalimat",
                content = "Tulis ulang teks di bawah ini agar lebih jelas, natural, dan ringkas:",
            )
            "qp-translate" -> copy(
                label = "Terjemahan ID/EN",
                content = "Terjemahkan teks berikut ke bahasa Inggris yang natural (jika sudah bahasa Inggris, terjemahkan ke Bahasa Indonesia):",
            )
            "qp-review" -> copy(
                label = "Tinjau Kode",
                content = "Tinjau rancangan atau kode berikut dari sudut pandang engineer senior, cantumkan hanya risiko prioritas tinggi dan saran perubahan minimal:",
            )
            else -> this
        }
        else -> this
    }
}

@Serializable
data class CookieSpec(
    val name: String,
    val value: String,
    val domain: String = ".muse.ai",
    val path: String = "/",
    val secure: Boolean = true,
    val httpOnly: Boolean = false,
    val sameSite: String? = null,
    val expirationDate: Double? = null,
    val hostOnly: Boolean? = null,
    val session: Boolean? = null,
)

@Serializable
data class BackupSummary(
    val accountCount: Int = 0,
    val cookieAccountCount: Int = 0,
    val groupCount: Int = 0,
    val skillCount: Int = 0,
    val pluginCount: Int = 0,
)

@Serializable
data class BackupEnvelope(
    val format: String = BackupCrypto.BACKUP_FORMAT,
    val version: Int = 1,
    val kdf: String = "pbkdf2-sha256",
    val iterations: Int = BackupCrypto.PBKDF2_ITERATIONS,
    val cipher: String = "AES-256-GCM",
    val salt: String,
    val iv: String,
    val tag: String,
    val ciphertext: String,
    val exportedAtMs: Long = System.currentTimeMillis(),
    val summary: BackupSummary = BackupSummary(),
)

/**
 * Mirrors desktop BackupPayload (camelCase). Desktop-only collections
 * (groupChats / externalAgents / skills / plugins) are preserved as raw JSON
 * elements when present or ignored safely on Android.
 */
@Serializable
data class BackupPayload(
    val version: Int = 1,
    val exportedAtMs: Long = System.currentTimeMillis(),
    val accounts: List<BackupAccountDto> = emptyList(),
    val accountCookies: Map<String, List<CookieSpec>> = emptyMap(),
    val quickPrompts: List<QuickPromptRecord> = emptyList(),
    val groupChats: List<JsonElement> = emptyList(),
    val externalAgents: List<JsonElement> = emptyList(),
    val museCodeProviders: List<JsonElement> = emptyList(),
    val skills: List<JsonElement> = emptyList(),
    val plugins: List<JsonElement> = emptyList(),
    val siteAdapterOverrides: List<JsonElement> = emptyList(),
)

@Serializable
data class BackupAccountDto(
    val id: String,
    val alias: String,
    val email: String? = null,
    val note: String = "",
    val tags: List<String> = emptyList(),
    val pinned: Boolean = false,
    val timezone: String? = null,
    val proxyUrl: String? = null,
    val createdAtMs: Long = System.currentTimeMillis(),
    val authState: String = "unknown",
)

@Serializable
data class WebDavConfig(
    val url: String = "",
    val username: String = "",
    val password: String = "",
    val filename: String = "muse-switcher-sync.musebackup",
)

@Serializable
data class AppSettings(
    val autoApproveEnabled: Boolean = false,
    val autoApprovePreferAlways: Boolean = true,
    val autoApproveAllTools: Boolean = false,
    val maxWarmWebViews: Int = 4,
    val desktopUserAgent: Boolean = false,
    val showBottomAccountBar: Boolean = false,
    val darkMode: String = "system", // "system" | "light" | "dark"
    val language: String = "system", // "system" | "zh-CN" | "zh-TW" | "en-US" | "ko-KR" | "ru-RU" | "id-ID"
    val notificationsEnabled: Boolean = true,
    val autoCheckUpdates: Boolean = true,
    val quickPrompts: List<QuickPromptRecord> = DEFAULT_QUICK_PROMPTS,
    val webDav: WebDavConfig = WebDavConfig(),
)

@Serializable
data class DesktopBackupCollections(
    val groupChats: List<JsonElement> = emptyList(),
    val externalAgents: List<JsonElement> = emptyList(),
    val museCodeProviders: List<JsonElement> = emptyList(),
    val skills: List<JsonElement> = emptyList(),
    val plugins: List<JsonElement> = emptyList(),
    val siteAdapterOverrides: List<JsonElement> = emptyList(),
)

@Serializable
data class PersistedAppState(
    val activeAccountId: String? = null,
    val accounts: List<AccountRecord> = emptyList(),
    val settings: AppSettings = AppSettings(),
    val desktopCollections: DesktopBackupCollections = DesktopBackupCollections(),
)

data class ReleaseUpdateInfo(
    val tagName: String,
    val version: String,
    val releaseNotesZh: String,
    val releaseNotesEn: String,
    val htmlUrl: String,
    val apkDownloadUrl: String?,
    val apkSha256: String?,
    val apkSha256Url: String?,
    val apkSizeBytes: Long = 0L,
    val hasUpdate: Boolean,
    val releaseNotesId: String = "",
) {
    fun notesFor(isEn: Boolean): String =
        if (isEn) releaseNotesEn.ifBlank { releaseNotesZh } else releaseNotesZh.ifBlank { releaseNotesEn }

    /** Chinese notes for Chinese UIs (converted for zh-TW), Indonesian notes when present for id-ID, English otherwise. */
    fun notesFor(locale: UiLocale): String = when (locale) {
        UiLocale.CHINESE -> notesFor(isEn = false)
        UiLocale.TRADITIONAL_CHINESE -> ZhTw.convert(notesFor(isEn = false))
        UiLocale.INDONESIAN -> releaseNotesId.ifBlank { notesFor(isEn = true) }
        else -> notesFor(isEn = true)
    }
}

@Serializable
internal data class GitHubReleaseDto(
    @SerialName("tag_name") val tagName: String = "",
    val body: String = "",
    @SerialName("html_url") val htmlUrl: String = "",
    val assets: List<GitHubAssetDto> = emptyList(),
)

@Serializable
internal data class GitHubAssetDto(
    val name: String = "",
    val size: Long = 0L,
    val digest: String? = null,
    @SerialName("browser_download_url") val browserDownloadUrl: String = "",
)
