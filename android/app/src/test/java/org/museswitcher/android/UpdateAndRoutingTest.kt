package org.museswitcher.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.museswitcher.android.data.AccountRecord
import org.museswitcher.android.data.AccountRouting
import org.museswitcher.android.data.BackupCrypto
import org.museswitcher.android.data.BackupPayload
import org.museswitcher.android.data.QuickPromptRecord
import org.museswitcher.android.data.QuotaInfo
import org.museswitcher.android.data.WebDavSync
import org.museswitcher.android.ui.UiLocale

class UpdateAndRoutingTest {

    @Test
    fun parsesGitHubNativeSha256DigestAndRejectsGarbage() {
        val validHex = "bbf0cc8329ea5e2f4a9cf0f05e731f14e726b3874b05667bf8515b7736ed973e"
        assertEquals(validHex, WebDavSync.parseGithubSha256Digest("sha256:$validHex"))
        assertEquals(validHex, WebDavSync.parseGithubSha256Digest("  SHA256:${validHex.uppercase()}  "))
        assertEquals(validHex, WebDavSync.parseGithubSha256Digest(validHex))
        assertNull(WebDavSync.parseGithubSha256Digest("sha256:short"))
        assertNull(WebDavSync.parseGithubSha256Digest("md5:$validHex"))
        assertNull(WebDavSync.parseGithubSha256Digest(null))
    }

    @Test
    fun trustedReleaseUrlEnforcesRepoScopeAndHttps() {
        assertTrue(WebDavSync.isTrustedUrl("https://github.com/lucaisgrowing/muse-switcher"))
        assertTrue(WebDavSync.isTrustedUrl("https://github.com/lucaisgrowing/muse-switcher/releases/download/v1.9.2/Muse-Switcher-1.9.2-Android.apk"))
        assertTrue(WebDavSync.isTrustedReleaseDownloadUrl("https://github.com/lucaisgrowing/muse-switcher/releases/download/v1.9.2/Muse-Switcher-1.9.2-Android.apk"))
        assertTrue(WebDavSync.isTrustedReleaseDownloadUrl("https://objects.githubusercontent.com/github-production-release-asset-2e65be/test"))
        assertTrue(WebDavSync.isTrustedReleaseDownloadUrl("https://release-assets.githubusercontent.com/github-production-release-asset/test"))
        assertFalse(WebDavSync.isTrustedUrl("http://github.com/lucaisgrowing/muse-switcher/releases/latest"))
        assertFalse(WebDavSync.isTrustedUrl("https://github.com/lucaisgrowing/muse-switcher-evil/releases/download/v1/malware.apk"))
        assertFalse(WebDavSync.isTrustedReleaseDownloadUrl("https://github.com/lucaisgrowing/muse-switcher-evil/releases/download/v1/malware.apk"))
        assertFalse(WebDavSync.isTrustedReleaseDownloadUrl("https://github.com/lucaisgrowing/muse-switcher/blob/main/README.md"))
        assertFalse(WebDavSync.isTrustedUrl("https://github.com/evil/other-repo/releases/download/v1/a.apk"))
        assertFalse(WebDavSync.isTrustedUrl("https://evil.example.com/Muse-Switcher.apk"))
    }

    @Test
    fun picksBestQuotaAccountAndSkipsLoggedOutOrExcluded() {
        val a1 = AccountRecord(
            id = "a1",
            alias = "Low",
            authState = "authenticated",
            quota = QuotaInfo(usedPercent = 90, remainingPercent = 10),
        )
        val a2 = AccountRecord(
            id = "a2",
            alias = "High",
            authState = "authenticated",
            quota = QuotaInfo(usedPercent = 20, remainingPercent = 80),
        )
        val a3 = AccountRecord(
            id = "a3",
            alias = "LoggedOut",
            authState = "logged_out",
            quota = QuotaInfo(usedPercent = 0, remainingPercent = 100),
        )
        val best = AccountRouting.pickBestQuotaAccount(listOf(a1, a2, a3))
        assertNotNull(best)
        assertEquals("a2", best!!.id)

        val next = AccountRouting.pickBestQuotaAccount(listOf(a1, a2, a3), excludeId = "a2")
        assertNotNull(next)
        assertEquals("a1", next!!.id)
    }

    @Test
    fun continueHandoffPromptBoundsLongTranscripts() {
        val huge = "A".repeat(8000)
        val promptZh = AccountRouting.buildContinueHandoffPrompt(huge, "主力号", locale = UiLocale.CHINESE)
        assertTrue(promptZh.contains("主力号"))
        assertTrue(promptZh.length < 4000)

        val promptEn = AccountRouting.buildContinueHandoffPrompt("Hello world", "Main", locale = UiLocale.ENGLISH)
        assertTrue(promptEn.contains("[Continue Handoff from \"Main\"]"))
        assertTrue(promptEn.contains("Hello world"))

        val promptKo = AccountRouting.buildContinueHandoffPrompt("최근 대화", "주 계정", locale = UiLocale.KOREAN)
        assertTrue(promptKo.contains("[계정 간 대화 이어가기 · 「주 계정」]"))
        assertTrue(promptKo.contains("최근 대화"))
        assertTrue(promptKo.contains("바로 다음 단계"))
        val emptyKo = AccountRouting.buildContinueHandoffPrompt("", "", locale = UiLocale.KOREAN)
        assertTrue(emptyKo.contains("최근 대화 내용이 없습니다"))
        assertTrue(emptyKo.contains("Muse"))

        val promptRu = AccountRouting.buildContinueHandoffPrompt("Недавний диалог", "Основной", locale = UiLocale.RUSSIAN)
        assertTrue(promptRu.contains("[Эстафета диалога · из «Основной»]"))
        assertTrue(promptRu.contains("Недавний диалог"))
        assertTrue(promptRu.contains("следующему шагу"))
        val emptyRu = AccountRouting.buildContinueHandoffPrompt("", "", locale = UiLocale.RUSSIAN)
        assertTrue(emptyRu.contains("Недавние сообщения не найдены"))
        assertTrue(emptyRu.contains("Muse"))
    }

    @Test
    fun backupPayloadPreservesQuickPromptsRoundTripAndDesktopContentSchema() {
        val prompts = listOf(
            QuickPromptRecord(id = "p1", label = "Summary", content = "Summarize this"),
        )
        val payload = BackupPayload(quickPrompts = prompts)
        val json = BackupCrypto.encryptToJson(payload, "secret-1234")
        val decoded = BackupCrypto.decryptEnvelopeBytes(json.toByteArray(Charsets.UTF_8), "secret-1234")
        assertEquals(1, decoded.quickPrompts.size)
        assertEquals("Summary", decoded.quickPrompts[0].label)
        assertEquals("Summarize this", decoded.quickPrompts[0].content)

        // Verify legacy Android "text" alias also deserializes cleanly
        val legacyJson = """{"id":"p2","label":"Legacy","text":"Old text field"}"""
        val legacy = org.museswitcher.android.data.MuseJson.decodeFromString(QuickPromptRecord.serializer(), legacyJson)
        assertEquals("Old text field", legacy.content)
    }
}
