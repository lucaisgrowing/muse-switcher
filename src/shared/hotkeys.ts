export const DEFAULT_QUICK_SEND_HOTKEY = "Alt+Shift+M";

const VALID_MODS = ["Ctrl", "Alt", "Shift", "Meta"] as const;
const FORBIDDEN_COMBOS = new Set([
  "Meta+Q",
  "Shift+Meta+Q",
  "Meta+W",
  "Meta+H",
  "Meta+M",
  "Alt+F4",
  "Ctrl+Alt+Delete",
]);

function normalizeKeyToken(raw: string): string | null {
  const k = raw.trim();
  if (!k) return null;
  if (/^[a-zA-Z]$/.test(k)) return k.toUpperCase();
  if (/^[0-9]$/.test(k)) return k;
  if (/^F([1-9]|1[0-2])$/i.test(k)) return k.toUpperCase();
  if (/^space$/i.test(k) || k === " ") return "Space";
  return null;
}

export function normalizeGlobalHotkey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const parts = raw
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return null;

  const mods = new Set<string>();
  let key: string | null = null;
  for (const part of parts) {
    const low = part.toLowerCase();
    if (low === "ctrl" || low === "control") mods.add("Ctrl");
    else if (low === "alt" || low === "option" || low === "opt") mods.add("Alt");
    else if (low === "shift") mods.add("Shift");
    else if (low === "meta" || low === "cmd" || low === "command" || low === "super" || low === "win") mods.add("Meta");
    else {
      if (key !== null) return null;
      key = normalizeKeyToken(part);
      if (!key) return null;
    }
  }

  // Must include at least one primary modifier (Ctrl, Alt, or Meta) + a key
  if (!key) return null;
  if (!mods.has("Ctrl") && !mods.has("Alt") && !mods.has("Meta")) return null;

  const orderedMods = VALID_MODS.filter((m) => mods.has(m));
  const canonical = [...orderedMods, key].join("+");
  if (FORBIDDEN_COMBOS.has(canonical)) return null;
  return canonical;
}

export function formatHotkeyDisplay(hotkey: string | null | undefined, isMac: boolean): string {
  const norm = normalizeGlobalHotkey(hotkey) || DEFAULT_QUICK_SEND_HOTKEY;
  if (!isMac) return norm;
  return norm
    .split("+")
    .map((p) => {
      if (p === "Meta") return "⌘";
      if (p === "Alt") return "⌥";
      if (p === "Shift") return "⇧";
      if (p === "Ctrl") return "⌃";
      return p;
    })
    .join("");
}

export function hotkeyFromKeyboardEvent(e: {
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  code?: string;
  key?: string;
}): string | null {
  const mods: string[] = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Meta");
  let key: string | null = null;
  const code = e.code || "";
  if (/^Key([A-Z])$/.test(code)) key = code.slice(3);
  else if (/^Digit([0-9])$/.test(code)) key = code.slice(5);
  else if (/^F([1-9]|1[0-2])$/.test(code)) key = code;
  else if (code === "Space") key = "Space";
  else if (e.key) key = normalizeKeyToken(e.key);
  if (!key) return null;
  return normalizeGlobalHotkey([...mods, key].join("+"));
}

export function matchesGlobalHotkeyEvent(
  e: { ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean; code?: string; key?: string },
  hotkey: string | null | undefined
): boolean {
  const target = normalizeGlobalHotkey(hotkey) || DEFAULT_QUICK_SEND_HOTKEY;
  const pressed = hotkeyFromKeyboardEvent(e);
  return pressed === target;
}
