/**
 * Taiwan Traditional Chinese (zh-TW, Taiwan IT terminology) display pass.
 *
 * The app's logic keeps its Simplified Chinese strings (they are compared against
 * Muse page text and backend messages), so conversion happens only at display time:
 * text nodes, placeholder/title/aria-label attributes, toasts and native confirm()
 * dialogs. User-authored areas marked data-no-i18n="1" and editable fields are left alone.
 */
import { ZH_TW_CHARS, ZH_TW_OVERRIDES, ZH_TW_PHRASES, ZH_TW_REGEX } from "./zh-tw-data";

const RUN_RE = /[\u3400-\u9fff]+/g;
const HAS_CJK = /[\u3400-\u9fff]/;
const REGEX_RULES: Array<[RegExp, string]> = ZH_TW_REGEX.map(([p, r]) => [new RegExp(p, "g"), r]);
let maxPhraseLen = 0;
for (const k of Object.keys(ZH_TW_PHRASES)) if (k.length > maxPhraseLen) maxPhraseLen = k.length;
const cache = new Map<string, string>();

function convertRun(run: string): string {
  const exact = ZH_TW_PHRASES[run];
  if (exact !== undefined) return exact;
  let out = "";
  let i = 0;
  while (i < run.length) {
    let matched = false;
    for (let len = Math.min(maxPhraseLen, run.length - i); len >= 2; len--) {
      const hit = ZH_TW_PHRASES[run.substr(i, len)];
      if (hit !== undefined) {
        out += hit;
        i += len;
        matched = true;
        break;
      }
    }
    if (!matched) {
      const c = run[i];
      out += ZH_TW_CHARS[c] ?? c;
      i += 1;
    }
  }
  return out;
}

export function toTaiwanChinese(raw: string): string {
  if (!raw || !HAS_CJK.test(raw)) return raw;
  const hit = cache.get(raw);
  if (hit !== undefined) return hit;
  let out = raw.replace(RUN_RE, convertRun);
  for (const [from, to] of ZH_TW_OVERRIDES) {
    if (out.includes(from)) out = out.split(from).join(to);
  }
  for (const [re, rep] of REGEX_RULES) out = out.replace(re, rep);
  if (cache.size > 5000) cache.clear();
  cache.set(raw, out);
  return out;
}

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE", "INPUT"]);
const ATTRS = ["placeholder", "title", "aria-label", "data-tooltip", "alt"];

// Remember what we wrote so a later pass (e.g. the observer seeing our own edit)
// never converts already-converted text again (文件 -> 檔案 is not idempotent).
const doneText = new WeakMap<Node, string>();
const doneAttr = new WeakMap<Element, Record<string, string>>();

function convertTextNode(node: Node): void {
  if (doneText.get(node) === node.nodeValue) return;
  const parent = node.parentElement;
  if (!parent || SKIP_TAGS.has(parent.tagName) || parent.isContentEditable) return;
  if (parent.closest('[data-no-i18n="1"]')) return;
  const val = node.nodeValue;
  if (!val || !HAS_CJK.test(val)) return;
  const next = toTaiwanChinese(val);
  doneText.set(node, next);
  if (next !== val) node.nodeValue = next;
}

function convertAttrs(el: Element): void {
  if (el.closest('[data-no-i18n="1"]')) return;
  let done = doneAttr.get(el);
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v && HAS_CJK.test(v) && done?.[a] !== v) {
      const next = toTaiwanChinese(v);
      if (!done) doneAttr.set(el, (done = {}));
      done[a] = next;
      if (next !== v) el.setAttribute(a, next);
    }
  }
}

export function applyTaiwanDomPass(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) {
    convertTextNode(root);
    return;
  }
  if (!(root instanceof Element) && !(root instanceof DocumentFragment)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null = walker.nextNode();
  while (node) {
    convertTextNode(node);
    node = walker.nextNode();
  }
  if (root instanceof Element) convertAttrs(root);
  (root as ParentNode).querySelectorAll?.(ATTRS.map((a) => `[${a}]`).join(",")).forEach(convertAttrs);
}

let observer: MutationObserver | null = null;
let enabled = false;
let nativeDialogsPatched = false;

/** Turn the live zh-TW pass on or off (on while the UI language is Chinese). */
export function setTaiwanChineseEnabled(on: boolean): void {
  enabled = on;
  if (!nativeDialogsPatched) {
    nativeDialogsPatched = true;
    const origConfirm = window.confirm.bind(window);
    const origAlert = window.alert.bind(window);
    const origPrompt = window.prompt.bind(window);
    window.confirm = (msg?: string) => origConfirm(enabled && msg ? toTaiwanChinese(String(msg)) : msg);
    window.alert = (msg?: unknown) => origAlert(enabled && msg ? toTaiwanChinese(String(msg)) : msg);
    window.prompt = (msg?: string, def?: string) => origPrompt(enabled && msg ? toTaiwanChinese(String(msg)) : msg, def);
  }
  if (on) {
    document.documentElement.lang = "zh-TW";
    if (document.title && !document.title.startsWith("Muse Switcher")) document.title = toTaiwanChinese(document.title);
    applyTaiwanDomPass(document.body);
    if (!observer) {
      observer = new MutationObserver((records) => {
        if (!enabled) return;
        for (const r of records) {
          if (r.type === "characterData") convertTextNode(r.target);
          else if (r.type === "attributes" && r.target instanceof Element) convertAttrs(r.target);
          else r.addedNodes.forEach((n) => applyTaiwanDomPass(n));
        }
      });
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ATTRS,
      });
    }
  } else if (observer) {
    observer.disconnect();
    observer = null;
  }
}
