/**
 * Traditional Chinese (Taiwan, zh-TW) display layer for the desktop renderer.
 *
 * zh-TW reuses every zh-CN code path (Simplified source strings) and converts text when
 * it is shown. Besides the full-render pass used by the other locales, a MutationObserver
 * converts text that is written outside a render (toasts, live timers, tooltips set later)
 * and native confirm/alert/prompt messages, so no Simplified text slips through.
 *
 * Skipped: script/style/code/pre, form fields, contenteditable areas, and anything inside
 * [data-no-i18n="1"] (user-authored content such as release notes or message editors).
 */
import { translateZhToTw } from "../shared/zh-tw.js";

export { translateZhToTw };

const HAS_CJK = /[\u3400-\u9fff]/;
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "CODE", "PRE"]);
const ATTRS = ["placeholder", "title", "aria-label", "data-tooltip", "alt"];

// Remember what this layer wrote, so a later pass (including the observer seeing our own
// edit) never converts the same text twice: a few conversions are not idempotent
// (e.g. 文档→文件, while a Simplified 文件 means "file" → 檔案).
const doneText = new WeakMap<Node, string>();
const doneAttr = new WeakMap<Element, Record<string, string>>();

function convertTextNode(node: Node): void {
  if (doneText.get(node) === node.nodeValue) return;
  const parent = node.parentElement;
  if (!parent || SKIP_TAGS.has(parent.tagName) || parent.isContentEditable) return;
  if (parent.closest('[data-no-i18n="1"]')) return;
  const val = node.nodeValue;
  if (!val || !HAS_CJK.test(val)) return;
  const next = translateZhToTw(val);
  doneText.set(node, next);
  if (next !== val) node.nodeValue = next;
}

function convertAttrs(el: Element): void {
  if (el.closest('[data-no-i18n="1"]')) return;
  let done = doneAttr.get(el);
  for (const attr of ATTRS) {
    const value = el.getAttribute(attr);
    if (!value || !HAS_CJK.test(value) || done?.[attr] === value) continue;
    const next = translateZhToTw(value);
    if (!done) doneAttr.set(el, (done = {}));
    done[attr] = next;
    if (next !== value) el.setAttribute(attr, next);
  }
}

/** Converts text nodes and display attributes under `root` (an element, fragment or text node). */
export function applyTaiwanDomPass(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) {
    convertTextNode(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null = walker.nextNode();
  while (node) {
    convertTextNode(node);
    node = walker.nextNode();
  }
  if (root.nodeType === Node.ELEMENT_NODE) convertAttrs(root as Element);
  (root as ParentNode).querySelectorAll(ATTRS.map((a) => `[${a}]`).join(",")).forEach(convertAttrs);
}

let observer: MutationObserver | null = null;
let liveEnabled = false;
let dialogsPatched = false;

function patchNativeDialogs(): void {
  if (dialogsPatched || typeof window === "undefined") return;
  dialogsPatched = true;
  const origConfirm = window.confirm.bind(window);
  const origAlert = window.alert.bind(window);
  const origPrompt = window.prompt.bind(window);
  window.confirm = (msg?: string) => origConfirm(liveEnabled && msg ? translateZhToTw(String(msg)) : msg);
  window.alert = (msg?: unknown) => origAlert(liveEnabled && msg ? translateZhToTw(String(msg)) : msg);
  window.prompt = (msg?: string, def?: string) =>
    origPrompt(liveEnabled && msg ? translateZhToTw(String(msg)) : msg, def);
}

/** Turns live zh-TW conversion of the whole document on (UI language zh-TW) or off. */
export function setTaiwanLiveConversion(on: boolean): void {
  if (typeof document === "undefined" || !document.body) return;
  liveEnabled = on;
  patchNativeDialogs();
  if (!on) {
    observer?.disconnect();
    observer = null;
    return;
  }
  applyTaiwanDomPass(document.body);
  if (observer) return;
  observer = new MutationObserver((records) => {
    if (!liveEnabled) return;
    for (const r of records) {
      if (r.type === "characterData") convertTextNode(r.target);
      else if (r.type === "attributes" && r.target.nodeType === Node.ELEMENT_NODE) convertAttrs(r.target as Element);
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
