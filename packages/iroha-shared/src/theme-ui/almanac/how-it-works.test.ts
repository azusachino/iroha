import { describe, expect, it } from "vitest";
import { HOW_IT_WORKS_TAB, howItWorksStages } from "./how-it-works";

// Nothing private may reach the public page: no machine names, no cluster
// names, no local hostnames, no credential words, no addresses, and no
// internal project names — the reading gateway is named by what the reader
// recognizes, not by what it is called here.
const PRIVATE_PATTERN = /(harus|k3s|\.local|tailscale|token|password|@|drifter)/i;

describe("how-it-works stages", () => {
  const stages = howItWorksStages();

  it("names exactly the five pipeline stages, in order", () => {
    expect(stages.map((stage) => stage.id)).toEqual([
      "sources",
      "intake",
      "canonical-store",
      "public-projection",
      "archive",
    ]);
    expect(stages.map((stage) => stage.label)).toEqual([
      "Sources",
      "Intake",
      "Canonical store",
      "Public projection",
      "This archive",
    ]);
  });

  it("gives every stage a plain, non-empty sentence", () => {
    for (const stage of stages) {
      const sentence = stage.sentence.trim();
      expect(sentence.length, stage.label).toBeGreaterThan(20);
      expect(sentence.endsWith("."), stage.label).toBe(true);
      // One plain sentence: no markup smuggled into the content.
      expect(sentence, stage.label).not.toMatch(/[<>{}]/);
    }
  });

  it("quotes nothing private in any label or sentence", () => {
    for (const stage of stages) {
      expect(stage.label).not.toMatch(PRIVATE_PATTERN);
      expect(stage.sentence).not.toMatch(PRIVATE_PATTERN);
    }
  });

  it("sources names only parsers that exist, and reading by its user-facing name", () => {
    const sources = stages.find((stage) => stage.id === "sources")?.sentence ?? "";
    expect(sources).toMatch(/GPX/);
    expect(sources).toMatch(/Apple Health/);
    expect(sources).toMatch(/Health Auto Export/);
    expect(sources).toMatch(/AniList/);
    expect(sources).toMatch(/Bangumi/);
    expect(sources).toMatch(/WeRead reading progress/);
    // FIT and TCX have no parser (parsers.IsImplemented) and never reach
    // this archive, so the page must not promise them.
    expect(sources).not.toMatch(/FIT/);
    expect(sources).not.toMatch(/TCX/);
  });

  it("describes the extra tab under a stable id", () => {
    expect(HOW_IT_WORKS_TAB.id).toBe("how");
    expect(HOW_IT_WORKS_TAB.label).toBe("How it works");
    expect(HOW_IT_WORKS_TAB.context.trim()).not.toBe("");
    expect(HOW_IT_WORKS_TAB.label).not.toMatch(PRIVATE_PATTERN);
    expect(HOW_IT_WORKS_TAB.context).not.toMatch(PRIVATE_PATTERN);
  });
});
