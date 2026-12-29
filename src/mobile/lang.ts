/**
 * UI language of the mobile Relay PWA: Simplified Chinese (the source strings) or Traditional
 * Chinese (Taiwan), which is the same text converted for display by the zh-TW DOM layer.
 * "auto" follows the phone: zh-TW / zh-HK / zh-MO / zh-Hant(-*) → Traditional, anything else → Simplified.
 */
export type MobileLangPref = "auto" | "zh-CN" | "zh-TW";
export type MobileLang = "zh-CN" | "zh-TW";

export const MOBILE_LANG_KEY = "muse_relay_language_v1";

export function normalizeMobileLangPref(raw: unknown): MobileLangPref {
  return raw === "zh-CN" || raw === "zh-TW" ? raw : "auto";
}

export function resolveMobileLang(pref: MobileLangPref, deviceLanguages: readonly string[]): MobileLang {
  if (pref !== "auto") return pref;
  const firstChinese = deviceLanguages.map((l) => String(l || "").toLowerCase()).find((l) => l === "zh" || l.startsWith("zh-"));
  if (firstChinese && /^zh-(?:tw|hk|mo|hant)\b/.test(firstChinese)) return "zh-TW";
  return "zh-CN";
}

export function loadMobileLangPref(storage: Pick<Storage, "getItem"> | null | undefined): MobileLangPref {
  try {
    return normalizeMobileLangPref(storage?.getItem(MOBILE_LANG_KEY));
  } catch {
    return "auto";
  }
}

export function saveMobileLangPref(storage: Pick<Storage, "setItem" | "removeItem"> | null | undefined, pref: MobileLangPref): void {
  try {
    if (pref === "auto") storage?.removeItem(MOBILE_LANG_KEY);
    else storage?.setItem(MOBILE_LANG_KEY, pref);
  } catch {
    /* private mode or storage disabled: keep the in-memory choice */
  }
}
