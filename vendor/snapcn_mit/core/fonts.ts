export const FONT_NAMES = ["Inter", "Source Serif 4", "JetBrains Mono"] as const;
export const FONTS: Record<string, string> = {
  Inter: "Inter, system-ui, -apple-system, sans-serif",
  "Source Serif 4": "\"Source Serif 4\", Georgia, serif",
  "JetBrains Mono": "\"JetBrains Mono\", ui-monospace, monospace",
};
export function resolveFont(name?: string): string {
  if (!name) return FONTS.Inter;
  return FONTS[name] ?? name;
}
