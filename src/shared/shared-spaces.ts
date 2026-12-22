export interface SharedSpaceBookmark {
  id: string;
  title: string;
  url: string;
  sourceAccountId?: string;
  createdAtMs: number;
}

export interface GroupBoundSpace {
  title: string;
  url: string;
  updatedAtMs: number;
}

export function normalizeMuseSpaceUrl(raw: string): string | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  if (host !== "muse.ai" && !host.endsWith(".muse.ai")) return null;
  return parsed.toString();
}

export function deriveSpaceTitle(url: string, explicitTitle?: string): string {
  const clean = String(explicitTitle || "").trim();
  if (clean) return clean.slice(0, 40);
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length >= 2 && segments[0].toLowerCase().includes("space")) {
      return `Space · ${segments[1].slice(0, 14)}`;
    }
    if (segments.length >= 2) {
      return `${segments[0]} / ${segments[1].slice(0, 14)}`;
    }
    if (segments.length === 1) {
      return `Muse · ${segments[0].slice(0, 18)}`;
    }
  } catch {
    // ignore
  }
  return "Muse Shared Space";
}

export function upsertSharedSpaceBookmark(
  list: SharedSpaceBookmark[],
  input: { title?: string; url: string; sourceAccountId?: string; nowMs?: number }
): SharedSpaceBookmark[] {
  const normalized = normalizeMuseSpaceUrl(input.url);
  if (!normalized) return list;
  const now = input.nowMs ?? Date.now();
  const title = deriveSpaceTitle(normalized, input.title);
  const existing = list.find((item) => item.url === normalized);
  const nextItem: SharedSpaceBookmark = {
    id: existing?.id || `sp_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    title,
    url: normalized,
    sourceAccountId: input.sourceAccountId || existing?.sourceAccountId,
    createdAtMs: now,
  };
  const rest = list.filter((item) => item.url !== normalized);
  return [nextItem, ...rest].slice(0, 30);
}

export function removeSharedSpaceBookmark(
  list: SharedSpaceBookmark[],
  id: string
): SharedSpaceBookmark[] {
  return list.filter((item) => item.id !== id);
}
