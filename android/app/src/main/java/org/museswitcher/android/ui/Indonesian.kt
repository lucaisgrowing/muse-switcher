package org.museswitcher.android.ui

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Simplified Chinese -> Indonesian (id-ID) with Indonesia IT terminology.
 *
 * Same terminology as the desktop renderer (src/renderer/i18n-dom-id.ts). The tables live in
 * the classpath resource /id_id_table.json, covering every Simplified string passed to
 * [AppLang.tr] without modifying call sites.
 *
 *  1. Exact phrase lookup first (whole string, then trimmed string), then ordered regex rules
 *     matched against the entire input (DOT_MATCHES_ALL so newlines are handled like Python's
 *     [\s\S]).
 *  2. Regex replacements substitute {{1}}, {{2}}, ... with the corresponding capture group
 *     literally, so characters such as $ or \ in user text (account names, URLs) are safe.
 *  3. If nothing matches, the English fallback [en] is returned; raw Simplified Chinese is
 *     never leaked to the user.
 */
object Indonesian {
    private class Tables(
        val exact: Map<String, String>,
        val regex: List<Pair<Regex, String>>,
    )

    private val tables: Tables by lazy { load() }
    private val cache = object : LinkedHashMap<String, String>(256, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>?): Boolean = size > 2000
    }

    private fun load(): Tables {
        val text = Indonesian::class.java.getResourceAsStream("/id_id_table.json")
            ?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
            ?: return Tables(emptyMap(), emptyList())
        val root = Json.parseToJsonElement(text).jsonObject
        fun obj(key: String): JsonObject = root[key]?.jsonObject ?: JsonObject(emptyMap())
        fun pairs(key: String): List<Pair<String, String>> = (root[key]?.jsonArray ?: JsonArray(emptyList())).map {
            val p = it.jsonArray
            p[0].jsonPrimitive.content to p[1].jsonPrimitive.content
        }
        val exact = HashMap<String, String>()
        for ((k, v) in obj("exact")) exact[k] = v.jsonPrimitive.content
        val regex = pairs("regex").mapNotNull { (p, r) ->
            runCatching { Regex(p, RegexOption.DOT_MATCHES_ALL) to r }.getOrNull()
        }
        return Tables(exact, regex)
    }

    /** Replaces every {{k}} token in [template] with capture group k, literally (no regex semantics). */
    private fun substitute(template: String, matchResult: MatchResult): String {
        val sb = StringBuilder(template.length)
        var i = 0
        while (i < template.length) {
            val start = template.indexOf("{{", i)
            if (start < 0) {
                sb.append(template, i, template.length)
                break
            }
            sb.append(template, i, start)
            val end = template.indexOf("}}", start + 2)
            if (end < 0) {
                sb.append(template, start, template.length)
                break
            }
            val token = template.substring(start + 2, end)
            val group = token.toIntOrNull()
            if (group != null && group in 1..matchResult.groupValues.lastIndex) {
                sb.append(matchResult.groupValues[group])
            } else {
                sb.append(template, start, end + 2)
            }
            i = end + 2
        }
        return sb.toString()
    }

    /** Converts Simplified Chinese text to Indonesian; returns [en] when no rule matches. */
    fun translate(zh: String, en: String): String {
        if (zh.isEmpty()) return en
        synchronized(cache) { cache[zh] }?.let { return it }
        val result = translateOnly(zh) ?: en
        synchronized(cache) { cache[zh] = result }
        return result
    }

    /** Returns the Indonesian translation for [zh] if an exact or regex rule matches, else null. */
    fun translateOnly(zh: String): String? {
        if (zh.isEmpty()) return null
        val t = tables
        t.exact[zh]?.let { return it }
        val trimmed = zh.trim()
        if (trimmed != zh) {
            t.exact[trimmed]?.let { hit ->
                val lead = zh.substring(0, zh.length - zh.trimStart().length)
                val trail = zh.substring(zh.trimEnd().length)
                return lead + hit + trail
            }
        }
        for ((re, rep) in t.regex) {
            re.matchEntire(zh)?.let { return substitute(rep, it) }
            if (trimmed != zh) {
                re.matchEntire(trimmed)?.let { match ->
                    val lead = zh.substring(0, zh.length - zh.trimStart().length)
                    val trail = zh.substring(zh.trimEnd().length)
                    return lead + substitute(rep, match) + trail
                }
            }
        }
        return null
    }

    /** True when the table contains at least one exact entry or one regex rule. */
    fun isReady(): Boolean = tables.exact.isNotEmpty() || tables.regex.isNotEmpty()

    /** Number of exact entries plus regex rules currently loaded. */
    fun entryCount(): Int = tables.exact.size + tables.regex.size

    /** Exact-table keys, useful for audits and parity checks. */
    fun tableKeys(): Set<String> = tables.exact.keys
}
