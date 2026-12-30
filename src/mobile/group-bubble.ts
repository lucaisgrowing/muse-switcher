/**
 * What a group-chat bubble shows. A member's reply is Muse / model content and keeps its
 * original text (rendered inside data-no-i18n). When there is no reply yet, the bubble shows
 * Muse Switcher's own text instead: the pending placeholder or the error reported by the
 * desktop (e.g. "等待回复超时"). That text is UI text, so it follows the UI language and is
 * converted under zh-TW like the rest of the interface.
 */
export interface GroupBubbleSource {
  content: string;
  status: string;
  error?: string | null;
}

export interface GroupBubbleBody {
  text: string;
  /** true = Muse Switcher's own placeholder / error text (translatable). */
  isSystemText: boolean;
}

export const GROUP_PENDING_PLACEHOLDER = "等待响应…";

export function groupBubbleBody(m: GroupBubbleSource): GroupBubbleBody {
  if (m.content) return { text: m.content, isSystemText: false };
  if (m.error) return { text: m.error, isSystemText: true };
  if (m.status === "pending") return { text: GROUP_PENDING_PLACEHOLDER, isSystemText: true };
  return { text: "", isSystemText: false };
}
