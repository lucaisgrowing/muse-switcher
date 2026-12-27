package org.museswitcher.android.data

import org.museswitcher.android.ui.AppLang
import org.museswitcher.android.ui.UiLocale
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonPrimitive
import java.text.SimpleDateFormat
import java.util.Base64
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Parses JSON, Netscape cookies.txt (including #HttpOnly_), and HTTP Cookie headers,
 * enforces the strict Muse/Meta domain allowlist, and formats Set-Cookie strings
 * for Android WebView Profile CookieManager.
 */
object CookieParser {
    val EXPORT_URLS = listOf(
        "https://muse.ai/",
        "https://www.muse.ai/",
        "https://www.meta.com/",
        "https://auth.meta.com/",
    )

    fun isAllowedMuseDomain(domain: String): Boolean {
        val d = domain.trim().trimStart('.').lowercase(Locale.ROOT)
        return d == "muse.ai" ||
            d.endsWith(".muse.ai") ||
            d == "meta.com" ||
            d.endsWith(".meta.com") ||
            d == "facebook.com" ||
            d.endsWith(".facebook.com")
    }

    fun parseCookieInput(raw: String, locale: UiLocale = AppLang.resolve("system")): List<CookieSpec> {
        val text = raw.trim()
        require(text.isNotEmpty()) { AppLang.tr(locale, "Cookie 内容为空", "Cookie contents are empty", "쿠키 내용이 비어 있습니다", "Содержимое Cookie пустое") }
        val out = mutableListOf<CookieSpec>()

        if (text.startsWith("[") || text.startsWith("{")) {
            try {
                val elem = MuseJson.parseToJsonElement(text)
                val arr = when (elem) {
                    is JsonArray -> elem
                    is JsonObject -> elem["cookies"] as? JsonArray
                    else -> null
                }
                if (arr != null) {
                    for (item in arr) {
                        val obj = item as? JsonObject ?: continue
                        val name = obj["name"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                        val value = obj["value"]?.jsonPrimitive?.contentOrNull.orEmpty()
                        val domain = obj["domain"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                            .ifEmpty { ".muse.ai" }
                        if (name.isEmpty() || !isAllowedMuseDomain(domain)) continue
                        val path = obj["path"]?.jsonPrimitive?.contentOrNull?.ifEmpty { "/" } ?: "/"
                        val secure = obj["secure"]?.jsonPrimitive?.booleanOrNull ?: true
                        val httpOnly = (obj["httpOnly"] ?: obj["http_only"])?.jsonPrimitive?.booleanOrNull ?: false
                        val sameSite = (obj["sameSite"] ?: obj["same_site"])?.jsonPrimitive?.contentOrNull
                        val exp = (obj["expirationDate"] ?: obj["expires"])?.jsonPrimitive?.doubleOrNull
                        val hostOnly = obj["hostOnly"]?.jsonPrimitive?.booleanOrNull
                        val session = obj["session"]?.jsonPrimitive?.booleanOrNull
                        out.add(
                            CookieSpec(
                                name = name,
                                value = value,
                                domain = domain,
                                path = path,
                                secure = secure,
                                httpOnly = httpOnly,
                                sameSite = sameSite,
                                expirationDate = exp,
                                hostOnly = hostOnly,
                                session = session,
                            )
                        )
                    }
                }
            } catch (_: Exception) {
                // Fall through to Netscape / Header parsers
            }
        }

        if (out.isEmpty() && text.contains('\t')) {
            for (rawLine in text.lineSequence()) {
                var line = rawLine.trim()
                if (line.isEmpty()) continue
                var httpOnly = false
                if (line.startsWith("#HttpOnly_")) {
                    httpOnly = true
                    line = line.removePrefix("#HttpOnly_")
                } else if (line.startsWith("#")) {
                    continue
                }
                val cols = line.split('\t')
                if (cols.size < 7) continue
                val domain = cols[0].trim()
                val path = cols[2].trim().ifEmpty { "/" }
                val secure = cols[3].equals("true", ignoreCase = true)
                val expRaw = cols[4].trim().toDoubleOrNull() ?: 0.0
                val name = cols[5].trim()
                val value = cols[6]
                if (name.isEmpty() || !isAllowedMuseDomain(domain)) continue
                out.add(
                    CookieSpec(
                        name = name,
                        value = value,
                        domain = domain,
                        path = path,
                        secure = secure,
                        httpOnly = httpOnly,
                        expirationDate = if (expRaw > 0.0) expRaw else null,
                        hostOnly = !domain.startsWith("."),
                        session = expRaw <= 0.0,
                    )
                )
            }
        }

        if (out.isEmpty() && text.contains('=')) {
            val header = text
                .removePrefix("Cookie:")
                .removePrefix("cookie:")
                .trim()
            for (pair in header.split(';')) {
                val idx = pair.indexOf('=')
                if (idx <= 0) continue
                val name = pair.substring(0, idx).trim()
                val value = pair.substring(idx + 1).trim()
                if (name.isEmpty()) continue
                out.add(
                    CookieSpec(
                        name = name,
                        value = value,
                        domain = ".muse.ai",
                        path = "/",
                        secure = true,
                        httpOnly = false,
                        hostOnly = false,
                        session = true,
                    )
                )
            }
        }

        require(out.isNotEmpty()) { AppLang.tr(locale, "未解析到有效的 Muse / Meta Cookie", "No valid Muse / Meta cookies found", "유효한 Muse / Meta 쿠키를 찾지 못했습니다", "Не найдено действительных Cookie Muse / Meta") }
        return out
    }

    /**
     * Converts a CookieSpec into a (url, Set-Cookie header) pair suitable for
     * Android's CookieManager.setCookie(url, header), preserving HttpOnly & Secure.
     */
    fun toSetCookiePair(spec: CookieSpec): Pair<String, String>? {
        if (spec.name.isBlank() || !isAllowedMuseDomain(spec.domain)) return null
        if (spec.name.any { it == '\r' || it == '\n' || it == ';' } ||
            spec.value.any { it == '\r' || it == '\n' || it == ';' }
        ) {
            return null
        }
        val cleanDomain = spec.domain.trim().trimStart('.').lowercase(Locale.ROOT)
        val scheme = if (spec.secure) "https" else "http"
        val targetUrl = "$scheme://$cleanDomain/"

        val sb = StringBuilder()
        sb.append(spec.name.trim()).append('=').append(spec.value)
        if (spec.hostOnly != true) {
            sb.append("; Domain=").append(cleanDomain)
        }
        val cleanPath = spec.path.ifBlank { "/" }
        sb.append("; Path=").append(cleanPath)
        if (spec.secure) sb.append("; Secure")
        if (spec.httpOnly) sb.append("; HttpOnly")
        when (spec.sameSite?.lowercase(Locale.ROOT)) {
            "none", "no_restriction" -> if (spec.secure) sb.append("; SameSite=None")
            "strict" -> sb.append("; SameSite=Strict")
            "lax" -> sb.append("; SameSite=Lax")
        }
        val exp = spec.expirationDate
        if (exp != null && exp > 0.0 && spec.session != true) {
            val fmt = SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss 'GMT'", Locale.US).apply {
                timeZone = TimeZone.getTimeZone("GMT")
            }
            sb.append("; Expires=").append(fmt.format(Date((exp * 1000.0).toLong())))
        }
        return targetUrl to sb.toString()
    }

    /**
     * Parses the Cookie header string returned by Android CookieManager.getCookie(httpsUrl)
     * into CookieSpec records attributed to the target domain.
     */
    fun fromCookieHeaderForDomain(header: String?, domain: String): List<CookieSpec> {
        if (header.isNullOrBlank() || !isAllowedMuseDomain(domain)) return emptyList()
        val out = mutableListOf<CookieSpec>()
        for (pair in header.split(';')) {
            val idx = pair.indexOf('=')
            if (idx <= 0) continue
            val name = pair.substring(0, idx).trim()
            val value = pair.substring(idx + 1).trim()
            if (name.isEmpty()) continue
            val isLikelyHttpOnly = name.contains("sess", ignoreCase = true) ||
                name == "xs" || name == "datr" || name == "sb"
            out.add(
                CookieSpec(
                    name = name,
                    value = value,
                    domain = domain,
                    path = "/",
                    secure = true,
                    httpOnly = isLikelyHttpOnly,
                    sameSite = "lax",
                )
            )
        }
        return out
    }

    fun summarizeExpiryMs(cookies: List<CookieSpec>, nowMs: Long = System.currentTimeMillis()): Long? {
        val nowSec = nowMs / 1000.0
        var best: Double? = null
        for (c in cookies) {
            val exp = c.expirationDate ?: continue
            if (exp > nowSec) {
                best = if (best == null) exp else maxOf(best, exp)
            }
        }
        return best?.let { (it * 1000.0).toLong() }
    }

    fun extractEmailHint(cookies: List<CookieSpec>): String? {
        val emailRegex = Regex("""[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}""")
        for (c in cookies) {
            findRealEmail(c.value, emailRegex)?.let { return it }
            if (c.value.contains('.')) {
                for (seg in c.value.split('.')) {
                    val decoded = try {
                        Base64.getUrlDecoder().decode(seg).toString(Charsets.UTF_8)
                    } catch (_: Exception) {
                        continue
                    }
                    findRealEmail(decoded, emailRegex)?.let { return it }
                }
            }
        }
        return null
    }

    private fun findRealEmail(text: String, regex: Regex): String? {
        for (m in regex.findAll(text)) {
            val candidate = m.value.lowercase(Locale.ROOT)
            if (candidate.endsWith(".muse.ai") || candidate.endsWith(".meta.com") || candidate.endsWith("example.com")) {
                continue
            }
            return candidate
        }
        return null
    }
}
