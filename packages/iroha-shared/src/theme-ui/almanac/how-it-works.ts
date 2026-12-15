// The "How it works" tab's stage data (issue #292): the archive's pipeline
// as typed content, so the tab the owner asked for is data, not markup, and
// the sentences stay unit-testable against the owning docs. Each sentence
// must remain true to docs/import-pipeline.md ("Supported Sources",
// "Cross-source selection and reconciliation") and docs/public-site-publishing.md
// ("Pipeline", "What is public", "Scope: one calendar year per part"), and
// quote nothing private: no hosts, no cluster names, no tokens.

/** One stage of the pipeline diagram: a short serif label and one plain
 * sentence. The order is the reading order a screen reader follows. */
export interface HowItWorksStage {
  /** A stable identifier, also the keyed `#each` id. */
  id: string;
  /** The stage's short serif label. */
  label: string;
  /** One plain sentence describing the stage. */
  sentence: string;
}

/** The stages in pipeline order: sources, intake, canonical store, public
 * projection, this archive. */
export function howItWorksStages(): HowItWorksStage[] {
  return [
    {
      id: "sources",
      label: "Sources",
      sentence:
        "Apple Health exports and Health Auto Export daily intake join GPX route files, AniList and Bangumi watch history, and WeRead reading progress.",
    },
    {
      id: "intake",
      label: "Intake",
      sentence:
        "Every upload is receipted as raw evidence, parsed at a recorded parser version, and can be reprocessed into a fresh interpretation.",
    },
    {
      id: "canonical-store",
      label: "Canonical store",
      sentence:
        "Compatible observations reconcile into one normalized record per activity, sleep night, or work, preferring the native source and keeping provenance.",
    },
    {
      id: "public-projection",
      label: "Public projection",
      sentence:
        "A validated, sanitized projection serves only public rows through an anonymous read API, one calendar year per part, with scores as aggregate buckets only.",
    },
    {
      id: "archive",
      label: "This archive",
      sentence:
        "This page reads that projection live: every tab, figure and list here is drawn from it.",
    },
  ];
}

/** The extra archive tab the Almanac composition appends: its id, tab label
 * and scope-line context. Grapher adds no tab, so only Almanac's entry in
 * the public registry references this. */
export const HOW_IT_WORKS_TAB = {
  id: "how",
  label: "How it works",
  context: "How this archive is made",
} as const;
