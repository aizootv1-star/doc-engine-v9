import { continueRender, delayRender, staticFile } from "remotion";

export const V9_FONTS = {
  sans: "V9Inter",
  devanagari: "V9Deva",
  mono: "V9Mono",
  display: "V9Anton",
  editorial: "V9Playfair",
  hand: "V9Kalam",
  grotesk: "V9Grotesk",
  wide: "V9Montserrat",
  stackSans: "V9Inter, V9Deva, sans-serif",
  stackDisplay: "V9Anton, V9Deva, sans-serif",
  stackWide: "V9Montserrat, V9Inter, sans-serif",
  stackEditorial: "V9Playfair, V9Deva, serif",
  stackMono: "V9Mono, monospace",
} as const;

let fontsPromise: Promise<void> | null = null;

export function ensureV9Fonts(): Promise<void> {
  if (fontsPromise) return fontsPromise;
  if (typeof document === "undefined" || typeof FontFace === "undefined") {
    fontsPromise = Promise.resolve();
    return fontsPromise;
  }

  const handle = delayRender("Loading bundled V9 typography assets");
  const specs: Array<[string, string, string]> = [
    [V9_FONTS.sans, "assets/fonts/Inter-500.ttf", "500"],
    [V9_FONTS.sans, "assets/fonts/Inter-700.ttf", "700"],
    [V9_FONTS.sans, "assets/fonts/Inter-800.ttf", "800"],
    [V9_FONTS.sans, "assets/fonts/Inter-900.ttf", "900"],
    [V9_FONTS.devanagari, "assets/fonts/NotoSansDevanagari-Regular.ttf", "400"],
    [V9_FONTS.devanagari, "assets/fonts/NotoSansDevanagari-600.ttf", "600"],
    [V9_FONTS.devanagari, "assets/fonts/NotoSansDevanagari-700.ttf", "700"],
    [V9_FONTS.devanagari, "assets/fonts/NotoSansDevanagari-800.ttf", "800"],
    [V9_FONTS.mono, "assets/fonts/JetBrainsMono-600.ttf", "600"],
    [V9_FONTS.mono, "assets/fonts/JetBrainsMono-700.ttf", "700"],
    [V9_FONTS.display, "assets/fonts/Anton-Regular.ttf", "400"],
    [V9_FONTS.editorial, "assets/fonts/PlayfairDisplay-Bold.ttf", "700"],
    [V9_FONTS.hand, "assets/fonts/Kalam-Bold.ttf", "700"],
    [V9_FONTS.grotesk, "assets/fonts/SpaceGrotesk-600.ttf", "600"],
    [V9_FONTS.grotesk, "assets/fonts/SpaceGrotesk-700.ttf", "700"],
    [V9_FONTS.wide, "assets/fonts/Montserrat-Bold.ttf", "700"],
    [V9_FONTS.wide, "assets/fonts/Montserrat-ExtraBold.ttf", "800"],
  ];

  fontsPromise = Promise.all(
    specs.map(async ([family, relPath, weight]) => {
      try {
        const face = new FontFace(family, `url("${staticFile(relPath)}")`, { weight });
        const loaded = await face.load();
        document.fonts.add(loaded);
      } catch (err) {
        console.warn(`[V9Fonts] Failed loading ${relPath}`, err);
      }
    }),
  )
    .then(() => {
      continueRender(handle);
    })
    .catch((err) => {
      console.error("[V9Fonts] Font setup failed", err);
      continueRender(handle);
    });

  return fontsPromise;
}
