export function initials(name: string): string {
  const s = (name || "M").trim();
  return (Array.from(s)[0] ?? "").toUpperCase();
}
