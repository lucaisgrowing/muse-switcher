package org.museswitcher.android.data

import org.museswitcher.android.ui.AppLang
import org.museswitcher.android.ui.UiLocale

/**
 * Smart quota routing and cross-account Continue handoff helpers (pure Kotlin, JUnit-testable).
 */
object AccountRouting {
    private const val MAX_TRANSCRIPT_CHARS = 3600

    fun remainingQuotaPercent(account: AccountRecord): Int? {
        val q = account.quota ?: return null
        val direct = q.remainingPercent?.coerceIn(0, 100)
        if (direct != null) return direct
        val used = q.usedPercent?.coerceIn(0, 100)
        return used?.let { (100 - it).coerceIn(0, 100) }
    }

    /**
     * Picks the healthiest candidate account with the highest remaining quota,
     * skipping logged-out accounts and optionally the current account.
     */
    fun pickBestQuotaAccount(
        accounts: List<AccountRecord>,
        excludeId: String? = null,
    ): AccountRecord? {
        val candidates = accounts.filter { acc ->
            acc.id != excludeId && acc.authState != "logged_out"
        }
        if (candidates.isEmpty()) return null

        return candidates.maxWithOrNull(
            compareBy<AccountRecord>(
                { acc ->
                    val rem = remainingQuotaPercent(acc)
                    when {
                        rem != null && rem > 0 -> 2
                        rem == null -> 1
                        else -> 0
                    }
                },
                { acc -> remainingQuotaPercent(acc) ?: -1 },
                { acc -> if (acc.pinned) 1 else 0 },
                { acc -> -acc.createdAtMs },
            )
        )
    }

    /**
     * Wraps recent conversation context extracted from the source Muse WebView
     * into a concise handoff prompt ready for injection into the target account.
     */
    fun buildContinueHandoffPrompt(
        rawTranscript: String,
        sourceAlias: String,
        locale: UiLocale,
    ): String {
        val cleaned = rawTranscript
            .replace("\r\n", "\n")
            .replace(Regex("\n{3,}"), "\n\n")
            .trim()
        val clipped = if (cleaned.length > MAX_TRANSCRIPT_CHARS) {
            "…\n" + cleaned.takeLast(MAX_TRANSCRIPT_CHARS)
        } else {
            cleaned
        }
        val safeAlias = sourceAlias.trim().ifEmpty { "Muse" }
        return buildString {
            appendLine(AppLang.tr(
                locale,
                "【跨账号续聊 · 来自「$safeAlias」】",
                "[Continue Handoff from \"$safeAlias\"]",
                "[계정 간 대화 이어가기 · 「$safeAlias」]",
                "[Эстафета диалога · из «$safeAlias»]",
            ))
            appendLine(AppLang.tr(
                locale,
                "以下是上一个账号的最近对话上下文，请直接衔接进度继续推进：",
                "Please pick up right where we left off based on the recent conversation context below:",
                "아래는 이전 계정에서 나눈 최근 대화입니다. 이 내용을 바탕으로 작업을 이어서 진행해 주세요.",
                "Ниже приведён недавний контекст диалога с предыдущего аккаунта — продолжите работу прямо с этого места:",
            ))
            appendLine()
            appendLine(clipped.ifEmpty {
                AppLang.tr(
                    locale,
                    "（未提取到最近对话内容，请继续我刚才的任务）",
                    "(No recent messages captured — please continue my previous task.)",
                    "(최근 대화 내용이 없습니다. 이전 작업을 계속해 주세요.)",
                    "(Недавние сообщения не найдены — пожалуйста, продолжите предыдущую задачу.)",
                )
            })
            appendLine()
            append(AppLang.tr(
                locale,
                "请确认已理解上下文，并直接继续下一步。",
                "Please confirm you have the context and continue the next step directly.",
                "대화 내용을 이해했다고 확인하고 바로 다음 단계를 진행해 주세요.",
                "Подтвердите, что контекст понятен, и сразу переходите к следующему шагу.",
            ))
        }
    }
}
