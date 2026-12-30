export type MobileLangPref = "auto" | "zh-CN" | "zh-TW" | "id-ID";
export type MobileLang = "zh-CN" | "zh-TW" | "id-ID";

export const MOBILE_LANG_KEY = "muse_relay_language_v1";

export function normalizeMobileLangPref(raw: unknown): MobileLangPref {
  return raw === "zh-CN" || raw === "zh-TW" || raw === "id-ID" ? raw : "auto";
}

export function resolveMobileLang(pref: MobileLangPref, deviceLanguages: readonly string[]): MobileLang {
  if (pref !== "auto") return pref;
  for (const raw of deviceLanguages) {
    const l = String(raw || "").toLowerCase();
    if (l === "id" || l.startsWith("id-") || l === "in" || l.startsWith("in-")) return "id-ID";
    if (l === "zh" || l.startsWith("zh-")) {
      if (/^zh-(?:tw|hk|mo|hant)\b/.test(l)) return "zh-TW";
      return "zh-CN";
    }
  }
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
