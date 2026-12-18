package org.museswitcher.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.museswitcher.android.data.BackupAccountDto
import org.museswitcher.android.data.BackupCrypto
import org.museswitcher.android.data.BackupPayload
import org.museswitcher.android.data.CookieParser
import org.museswitcher.android.data.CookieSpec
import org.museswitcher.android.data.WebDavConfig
import org.museswitcher.android.data.WebDavSync

class BackupCryptoAndCookieTest {
    @Test
    fun backupCryptoRoundTripAndBomAndWrongPassphrase() {
        val payload = BackupPayload(
            version = 1,
            exportedAtMs = 1_766_000_000_000L,
            accounts = listOf(
                BackupAccountDto(
                    id = "acc-1",
                    alias = "主力号",
                    email = "alice@example.org",
                    note = "Plus",
                    pinned = true,
                    timezone = "America/Los_Angeles",
                )
            ),
            accountCookies = mapOf(
                "acc-1" to listOf(
                    CookieSpec(
                        name = "hatch_sess",
                        value = "secret-session-value",
                        domain = ".muse.ai",
                        path = "/",
                        secure = true,
                        httpOnly = true,
                        sameSite = "Lax",
                        expirationDate = 1_900_000_000.0,
                    )
                )
            ),
        )

        val json = BackupCrypto.encryptToJson(payload, "my-strong-pass")
        val withBom = byteArrayOf(0xEF.toByte(), 0xBB.toByte(), 0xBF.toByte()) + json.toByteArray(Charsets.UTF_8)
        val decoded = BackupCrypto.decryptEnvelopeBytes(withBom, "my-strong-pass")

        assertEquals(1, decoded.accounts.size)
        assertEquals("主力号", decoded.accounts[0].alias)
        assertEquals("America/Los_Angeles", decoded.accounts[0].timezone)
        val ck = decoded.accountCookies["acc-1"]?.firstOrNull()
        assertNotNull(ck)
        assertEquals("hatch_sess", ck?.name)
        assertEquals(true, ck?.httpOnly)

        var failed = false
        try {
            BackupCrypto.decryptEnvelopeBytes(json.toByteArray(Charsets.UTF_8), "wrong-pass")
        } catch (_: IllegalArgumentException) {
            failed = true
        }
        assertTrue("Wrong passphrase must fail decryption", failed)
    }

    @Test
    fun backupCryptoRejectsExcessiveIterations() {
        val payload = BackupPayload(accounts = emptyList())
        val json = BackupCrypto.encryptToJson(payload, "pass1234")
            .replace("\"iterations\":150000", "\"iterations\":5000000")
        var rejected = false
        try {
            BackupCrypto.decryptEnvelopeBytes(json.toByteArray(Charsets.UTF_8), "pass1234")
        } catch (_: IllegalArgumentException) {
            rejected = true
        }
        assertTrue("Excessive PBKDF2 iterations must be rejected", rejected)
    }

    @Test
    fun cookieParserFiltersDomainsAndPreservesHttpOnly() {
        val netscape = """
            # Netscape HTTP Cookie File
            #HttpOnly_.muse.ai	TRUE	/	TRUE	1900000000	hatch_sess	abc123
            .evil.com	TRUE	/	TRUE	1900000000	steal	nope
            .notmuse.ai	TRUE	/	TRUE	1900000000	fake	nope
            .meta.com	TRUE	/	TRUE	1900000000	datr	meta_val
        """.trimIndent()

        val parsed = CookieParser.parseCookieInput(netscape)
        assertEquals(2, parsed.size)
        assertEquals("hatch_sess", parsed[0].name)
        assertTrue(parsed[0].httpOnly)
        assertEquals("datr", parsed[1].name)

        val pair = CookieParser.toSetCookiePair(parsed[0])
        assertNotNull(pair)
        assertEquals("https://muse.ai/", pair!!.first)
        assertTrue(pair.second.contains("HttpOnly"))
        assertTrue(pair.second.contains("Secure"))

        // Reject header injection characters in cookie value
        val injected = CookieParser.toSetCookiePair(
            CookieSpec(name = "bad", value = "x\r\nSet-Cookie: y=1", domain = ".muse.ai")
        )
        assertNull(injected)
    }

    @Test
    fun webDavValidationAndSemverComparison() {
        val ok = WebDavSync.resolveRemoteUrl(
            WebDavConfig(url = "https://dav.jianguoyun.com/dav/muse", filename = "muse-switcher-sync.musebackup")
        )
        assertEquals("https://dav.jianguoyun.com/dav/muse/muse-switcher-sync.musebackup", ok.toString())

        var blockedHttp = false
        try {
            WebDavSync.resolveRemoteUrl(WebDavConfig(url = "http://public.example.com/dav"))
        } catch (_: IllegalArgumentException) {
            blockedHttp = true
        }
        assertTrue("Public HTTP WebDAV must be rejected", blockedHttp)

        var blockedTraversal = false
        try {
            WebDavSync.resolveRemoteUrl(WebDavConfig(url = "https://dav.jianguoyun.com/dav", filename = "../secret.txt"))
        } catch (_: IllegalArgumentException) {
            blockedTraversal = true
        }
        assertTrue("Path traversal filename must be rejected", blockedTraversal)

        assertTrue(WebDavSync.compareSemver("1.1.0", "1.0.0") > 0)
        assertTrue(WebDavSync.compareSemver("1.0.0", "1.0.0") == 0)
        assertTrue(WebDavSync.compareSemver("1.9.0", "1.10.0") < 0)
        assertTrue(WebDavSync.isTrustedUrl("https://github.com/lucaisgrowing/muse-switcher/releases"))
        assertFalse(WebDavSync.isTrustedUrl("https://evil.example.com/muse.apk"))
    }
}
