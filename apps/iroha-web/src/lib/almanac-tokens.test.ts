import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The Almanac token layer is inert until something sets
// data-language="almanac", so this test reads the CSS files directly instead
// of rendering a page: it proves the layer is complete and legible (WCAG
// contrast on the Almanac paper) in both modes before any surface can select
// it. Parsers here are deliberately narrow — they only need to read the
// literal hex/rgb values these files contain.

const themeDir = new URL(
  "../../../../packages/iroha-shared/src/theme/",
  import.meta.url,
);
const almanacCss = readFileSync(new URL("almanac.css", themeDir), "utf8");
const themesCss = readFileSync(new URL("themes.css", themeDir), "utf8");
const paletteCss = readFileSync(new URL("palette.css", themeDir), "utf8");

/** Extract the body of one `{ ... }` block whose selector matches exactly. */
function block(css: string, selector: string): string | undefined {
  const pattern = new RegExp(
    `${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{`,
  );
  const match = pattern.exec(css);
  if (!match) return undefined;
  let depth = 1;
  let end = match.index + match[0].length;
  while (depth > 0 && end < css.length) {
    const char = css[end];
    if (char === "{") depth += 1;
    if (char === "}") depth -= 1;
    end += 1;
  }
  return css.slice(match.index + match[0].length, end - 1);
}

/** Parse `--token: value;` declarations into a map. */
function tokens(blockBody: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const [, name, value] of blockBody.matchAll(
    /(--[\w-]+)\s*:\s*([^;]+);/g,
  )) {
    map.set(name, value.trim());
  }
  return map;
}

/** Every colour token palette.css registers with @property. */
const registeredColors = [
  ...paletteCss.matchAll(/@property\s+(--[\w-]+)/g),
].map((match) => match[1]);
// The grid token is a hairline, not a mark: it is deliberately subtle and is
// excluded from the mark-contrast floor (it must still be defined).
const gridToken = "--chart-grid";
const markTokens = registeredColors.filter((name) => name !== gridToken);

function hexToRgb(hex: string): [number, number, number, number] | undefined {
  const digits = hex.replace(/^#/, "");
  if (![3, 6, 8].includes(digits.length)) return undefined;
  const expand =
    digits.length === 3 ? [...digits].map((d) => d + d).join("") : digits;
  const channel = (offset: number) =>
    parseInt(expand.slice(offset, offset + 2), 16);
  return [
    channel(0),
    channel(2),
    channel(4),
    digits.length === 8 ? parseInt(expand.slice(6, 8), 16) / 255 : 1,
  ];
}

function functionToRgb(
  value: string,
): [number, number, number, number] | undefined {
  const match = /^rgba?\(([^)]+)\)$/.exec(value);
  if (!match) return undefined;
  const parts = match[1].split(/\s*[/,]\s*/).filter(Boolean);
  if (parts.length < 3) return undefined;
  const channel = (raw: string) =>
    raw.endsWith("%") ? (parseFloat(raw) / 100) * 255 : parseFloat(raw);
  return [
    channel(parts[0]),
    channel(parts[1]),
    channel(parts[2]),
    parts[3] === undefined
      ? 1
      : parts[3].endsWith("%")
        ? parseFloat(parts[3]) / 100
        : parseFloat(parts[3]),
  ];
}

/** Parse a colour the way these token files write them, compositing alpha
    over the surface it will be read on. Returns undefined for non-colour
    values (var() chains resolve first; `none` and gradients are not marks). */
function toRgb(value: string, surface: [number, number, number, number]) {
  let resolved = value;
  for (let hops = 0; hops < 4 && resolved.startsWith("var("); hops += 1) {
    const target = /^var\((--[\w-]+)\)$/.exec(resolved.trim())?.[1];
    if (!target) return undefined;
    resolved = allTokens.get(target) ?? "";
  }
  resolved = resolved.trim();
  const rgb = resolved.startsWith("#")
    ? hexToRgb(resolved)
    : functionToRgb(resolved);
  if (!rgb) return undefined;
  const [r, g, b, alpha] = rgb;
  if (alpha >= 1) return [r, g, b] as [number, number, number];
  // Composite the translucent value over the same-mode surface.
  const mix = (channel: number, over: number) =>
    Math.round(channel * alpha + over * (1 - alpha));
  return [mix(r, surface[0]), mix(g, surface[1]), mix(b, surface[2])] as [
    number,
    number,
    number,
  ];
}

function luminance([r, g, b]: [number, number, number]): number {
  const srgb = (channel: number) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
}

function contrastRatio(
  a: [number, number, number],
  b: [number, number, number],
): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// Mode is data-theme like Grapher: the unqualified block is dark (the
// default), the [data-theme="light"] block overrides.
const modes = {
  dark: 'html:root[data-language="almanac"]',
  light: 'html:root[data-language="almanac"][data-theme="light"]',
} as const;

const grapherBlocks = {
  dark: 'html:root[data-language="grapher"]',
  light: 'html:root[data-language="grapher"][data-theme="light"]',
} as const;

// Flattened lookup so var() references resolve across the whole layer.
const allTokens = new Map<string, string>();
const almanacTokens: Record<keyof typeof modes, Map<string, string>> = {
  dark: new Map(),
  light: new Map(),
};
for (const [mode, selector] of Object.entries(modes) as [
  keyof typeof modes,
  string,
][]) {
  const parsed = tokens(block(almanacCss, selector) ?? "");
  almanacTokens[mode] = parsed;
  for (const [name, value] of parsed) allTokens.set(name, value);
}

function token(mode: keyof typeof modes, name: string): string {
  const value = almanacTokens[mode].get(name);
  expect(value, `${name} is defined for Almanac in ${mode}`).toBeDefined();
  return value as string;
}

function paperRgb(mode: keyof typeof modes): [number, number, number] {
  const rgb = toRgb(token(mode, "--almanac-paper"), [0, 0, 0, 1]);
  expect(
    rgb,
    "--almanac-paper is a literal colour in both modes",
  ).toBeDefined();
  return rgb as [number, number, number];
}

function contrastOnPaper(mode: keyof typeof modes, name: string): number {
  const paper = paperRgb(mode);
  const rgb = toRgb(token(mode, name), [paper[0], paper[1], paper[2], 1]);
  expect(rgb, `${name} is a parseable colour in ${mode}`).toBeDefined();
  return contrastRatio(rgb as [number, number, number], paper);
}

for (const mode of Object.keys(modes) as (keyof typeof modes)[]) {
  describe(`almanac tokens (${mode})`, () => {
    it("defines every custom property the Grapher layer defines", () => {
      // Grapher light mode is the base (dark) block plus the light
      // overrides, so Almanac's light block is checked against the union of
      // both Grapher blocks, not Grapher's light block alone.
      const grapher = tokens(block(themesCss, grapherBlocks.dark) ?? "");
      if (mode === "light") {
        for (const [name, value] of tokens(
          block(themesCss, grapherBlocks.light) ?? "",
        )) {
          grapher.set(name, value);
        }
      }
      expect(grapher.size).toBeGreaterThan(0);
      const missing = [...grapher.keys()].filter(
        (name) => !almanacTokens[mode].has(name),
      );
      expect(missing, `missing for almanac in ${mode}`).toEqual([]);
    });

    it("defines every palette-registered colour token", () => {
      const missing = registeredColors.filter(
        (name) => !almanacTokens[mode].has(name),
      );
      expect(missing, `missing for almanac in ${mode}`).toEqual([]);
    });

    it("keeps body text on paper at 4.5:1 or better", () => {
      expect(contrastOnPaper(mode, "--almanac-ink")).toBeGreaterThanOrEqual(
        4.5,
      );
    });

    it("keeps muted text on paper at 4.5:1 or better", () => {
      expect(
        contrastOnPaper(mode, "--almanac-ink-muted"),
      ).toBeGreaterThanOrEqual(4.5);
    });

    it("keeps the accent on paper at 3:1 or better", () => {
      expect(contrastOnPaper(mode, "--accent")).toBeGreaterThanOrEqual(3);
      expect(contrastOnPaper(mode, "--almanac-accent")).toBeGreaterThanOrEqual(
        3,
      );
    });

    it("keeps every chart mark colour on paper at 3:1 or better", () => {
      const failures = markTokens
        .map((name) => [name, contrastOnPaper(mode, name)] as const)
        .filter(([, ratio]) => ratio < 3)
        .map(([name, ratio]) => `${name} ${ratio.toFixed(2)}`);
      expect(failures).toEqual([]);
    });

    it("still defines the grid hairline (subtle by design, not a mark)", () => {
      expect(almanacTokens[mode].has(gridToken)).toBe(true);
    });
  });
}
