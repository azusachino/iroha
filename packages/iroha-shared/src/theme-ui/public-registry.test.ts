import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { DesignLanguage } from "../theme/themes";
import {
  effectivePublicLanguage,
  getPublicMediaComposition,
  getPublicReadingComposition,
  getPublicRunComposition,
  getPublicShowcaseExtras,
  getPublicShell,
  getPublicShowcaseFrame,
} from "./public-registry";

describe("public-registry", () => {
  it("maps each known language to its own shell", () => {
    expect(getPublicShell("grapher")).toBeTypeOf("function");
    expect(getPublicShell("almanac")).not.toBe(getPublicShell("grapher"));
  });

  it("maps each known language to its own showcase frame", () => {
    expect(getPublicShowcaseFrame("grapher")).toBeTypeOf("function");
    expect(getPublicShowcaseFrame("almanac")).not.toBe(
      getPublicShowcaseFrame("grapher"),
    );
  });

  it("maps each known language to its own media composition", () => {
    const grapher = getPublicMediaComposition("grapher");
    const almanac = getPublicMediaComposition("almanac");
    expect(grapher.charts).toBeTypeOf("function");
    expect(grapher.list).toBeTypeOf("function");
    expect(almanac.charts).not.toBe(grapher.charts);
    expect(almanac.list).not.toBe(grapher.list);
  });

  it("maps each known language to its own reading composition", () => {
    const grapher = getPublicReadingComposition("grapher");
    const almanac = getPublicReadingComposition("almanac");
    expect(grapher).toBeTypeOf("function");
    expect(almanac).not.toBe(grapher);
  });

  it("maps each known language to its own run composition", () => {
    const grapher = getPublicRunComposition("grapher");
    const almanac = getPublicRunComposition("almanac");
    expect(grapher.statFigure).toBeTypeOf("function");
    expect(grapher.section).toBeTypeOf("function");
    expect(almanac.statFigure).not.toBe(grapher.statFigure);
    expect(almanac.section).not.toBe(grapher.section);
    // Grapher keeps its tiled stat grid in the panel itself; Almanac renders
    // the whole row through its own ruled stat row.
    expect(grapher.statRow).toBeUndefined();
    expect(almanac.statRow).toBeTypeOf("function");
  });

  it("offers the How it works tab only under Almanac", () => {
    // Grapher's showcase is unchanged: no extra tab, no extra panel.
    expect(getPublicShowcaseExtras("grapher")).toBeUndefined();
    const extras = getPublicShowcaseExtras("almanac");
    expect(extras?.tab.id).toBe("how");
    expect(extras?.tab.label).toBe("How it works");
    expect(extras?.panel).toBeTypeOf("function");
  });

  it("imports only the public shells and frames, never the cockpit registry", () => {
    // The tier-2 invariant: the public path resolves its shell and its
    // showcase frame through this file, so this file must not pull any
    // cockpit composition the way registry.ts does.
    const source = readFileSync(
      fileURLToPath(new URL("./public-registry.ts", import.meta.url)),
      "utf8",
    );
    const imports = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map(
      (match) => match[1],
    );
    expect(imports).toEqual(
      expect.arrayContaining([
        "./grapher/PublicShell.svelte",
        "./almanac/PublicShell.svelte",
        "./grapher/ShowcaseFrame.svelte",
        "./almanac/ShowcaseFrame.svelte",
        "./grapher/PublicMediaCharts.svelte",
        "./almanac/PublicMediaCharts.svelte",
        "./components/PublicMediaList.svelte",
        "./almanac/PublicMediaList.svelte",
        "./grapher/PublicReading.svelte",
        "./almanac/PublicBooks.svelte",
        "../components/StatTile.svelte",
        "../components/PanelFrame.svelte",
        "./almanac/StatFigure.svelte",
        "./almanac/StatRow.svelte",
        "./almanac/RuledSection.svelte",
        "./almanac/HowItWorks.svelte",
        "./almanac/how-it-works",
      ]),
    );
    for (const specifier of imports) {
      expect(specifier, "public-registry imports").not.toMatch(
        /registry|Today|Sleep|Expenses|Reports|Daily|Activities|Dashboard|Media\/|ActivityDetail|grapher\/Shell/,
      );
    }
  });

  it("covers every design language, so a caller never falls off the map", () => {
    const languages: DesignLanguage[] = ["grapher", "almanac"];
    for (const language of languages) {
      expect(getPublicShell(language)).toBeTruthy();
      expect(getPublicShowcaseFrame(language)).toBeTruthy();
      const media = getPublicMediaComposition(language);
      expect(media.charts).toBeTruthy();
      expect(media.list).toBeTruthy();
      expect(getPublicReadingComposition(language)).toBeTruthy();
      expect(getPublicRunComposition(language)).toBeTruthy();
    }
  });

  it("falls back to Grapher on a host without a document", () => {
    // Vitest runs in node, so this is exactly the guard's no-document branch;
    // the attribute-reading branch is e2e-covered (almanac-public-shell and
    // almanac-showcase-frame both store a choice and read html[data-language]).
    expect(effectivePublicLanguage()).toBe("grapher");
  });
});
