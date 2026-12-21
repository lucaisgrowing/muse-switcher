package org.museswitcher.android.net

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AccountProxyManagerTest {
    @Test
    fun parsesStandardAndShorthandProxyUrls() {
        assertNull(AccountProxyManager.normalizeProxyInput("   "))

        val direct = AccountProxyManager.parseProxySpec("127.0.0.1:7890")
        assertEquals("http", direct.scheme)
        assertEquals("127.0.0.1", direct.host)
        assertEquals(7890, direct.port)
        assertFalse(direct.hasAuth)
        assertEquals("http://127.0.0.1:7890", direct.normalizedUrl)

        val socks = AccountProxyManager.parseProxySpec("socks5h://alice:s3cr3t@proxy.example.com:1080")
        assertEquals("socks5", socks.scheme)
        assertEquals("proxy.example.com", socks.host)
        assertEquals(1080, socks.port)
        assertTrue(socks.hasAuth)
        assertEquals("alice", socks.username)
        assertEquals("s3cr3t", socks.password)

        val quad = AccountProxyManager.parseProxySpec("1.2.3.4:8888:user1:pass1")
        assertEquals("http", quad.scheme)
        assertEquals("1.2.3.4", quad.host)
        assertEquals(8888, quad.port)
        assertEquals("user1", quad.username)
        assertEquals("pass1", quad.password)

        assertEquals("socks5://proxy.example.com:1080", AccountProxyManager.maskProxyForDisplay(socks.normalizedUrl))
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsUnsupportedScheme() {
        AccountProxyManager.parseProxySpec("ftp://127.0.0.1:21")
    }
}
