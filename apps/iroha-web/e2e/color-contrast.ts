// Parses a computed CSS colour (rgb() or color(srgb …), the two forms
// Chromium serializes computed paint into) into sRGB 0-255 channels and
// computes the WCAG 2.x relative-luminance contrast ratio, so a spec can
// assert non-text contrast from computed paint without pixel sampling.
export function parseComputedColor(paint: string): [number, number, number] {
  const rgb = paint.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const srgb = paint.match(/^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
  if (srgb)
    return [
      Number(srgb[1]) * 255,
      Number(srgb[2]) * 255,
      Number(srgb[3]) * 255,
    ];
  throw new Error(`Unsupported computed colour: ${paint}`);
}

export function relativeLuminance([r, g, b]: [number, number, number]): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(
  a: [number, number, number],
  b: [number, number, number],
): number {
  const [lighter, darker] =
    relativeLuminance(a) >= relativeLuminance(b)
      ? [relativeLuminance(a), relativeLuminance(b)]
      : [relativeLuminance(b), relativeLuminance(a)];
  return (lighter + 0.05) / (darker + 0.05);
}
