export const THEME_IDS = ["grapher", "almanac"] as const;

export type DesignLanguage = (typeof THEME_IDS)[number];

export const THEME_ROUTES = [
  "today",
  "dashboard",
  "daily",
  "activities",
  "activity-detail",
  "sleep",
  "media",
  "media-detail",
  "expenses",
  "reports",
] as const;

export type ThemeRoute = (typeof THEME_ROUTES)[number];
export type ThemeImplementationStatus = "palette-only" | "preview" | "curated";

export type ThemePageLens = {
  question: string;
  lead: string;
  time: string;
  interaction: string;
  detail: string;
  avoid: string;
};

export type ThemeIdentity = {
  id: DesignLanguage;
  label: string;
  hint: string;
  description: string;
  mark: string;
  swatch: string;
  lenses: {
    expenses: ThemePageLens;
    reports: ThemePageLens;
  };
};

export const THEME_IDENTITIES = {
  grapher: {
    id: "grapher",
    label: "Iroha Grapher",
    hint: "trends and comparisons",
    description: "An evidence-first language for comparison and change.",
    mark: "↗",
    swatch: "#00d2b4",
    lenses: {
      expenses: {
        question: "How did spending move?",
        lead: "Daily and category comparisons with unit-safe money values.",
        time: "Selected month on a canonical day axis.",
        interaction: "Read the curve, change dimensions, inspect exact rows.",
        detail: "The ledger and table are the evidence layer.",
        avoid: "Do not compare currencies as if they were one value.",
      },
      reports: {
        question: "What changed across the year?",
        lead: "Aligned twelve-month comparisons across all available domains.",
        time: "Twelve monthly points ending at the selected month.",
        interaction: "Read slopes and deltas, then inspect the selected month.",
        detail: "Exact section facts and method metadata follow charts.",
        avoid:
          "Do not draw a trend for an empty month or annualize a partial one.",
      },
    },
  },
  almanac: {
    id: "almanac",
    label: "Iroha Almanac",
    hint: "ruled pages and ledgers",
    description: "An editorial almanac: ruled pages, serif voices, recorded days.",
    mark: "❦",
    swatch: "#b4311f",
    lenses: {
      expenses: {
        question: "What did the ledger record?",
        lead: "The month's spending set as ruled entries on one page.",
        time: "One month, read top to bottom by day.",
        interaction: "Read the entries, then follow one category's rule across the month.",
        detail: "The ledger and table are the record; the entries are the summary.",
        avoid: "Do not compare currencies as if they were one value.",
      },
      reports: {
        question: "What did the year record?",
        lead: "Twelve ruled months, one column each, side by side.",
        time: "Twelve monthly entries ending at the selected month.",
        interaction: "Read the entries in order, then inspect the selected month.",
        detail: "Exact section facts and method metadata follow the columns.",
        avoid: "Do not read an empty month as a zero.",
      },
    },
  },
} as const satisfies Record<DesignLanguage, ThemeIdentity>;

export type ThemePrimitives<Language extends DesignLanguage = DesignLanguage> =
  {
    periodControl: { appearance: Language };
  };

export type ThemeDefinition<Components> = {
  identity: ThemeIdentity;
  implementation: ThemeImplementationStatus;
  primitives: ThemePrimitives;
  routes: readonly ThemeRoute[];
  /** A preview language owns a subset of the renderers; the registry's
   * accessor falls back to a curated language's renderer for the rest. */
  components: Partial<Components>;
};

export function isDesignLanguage(
  value: string | null | undefined,
): value is DesignLanguage {
  return THEME_IDS.some((id) => id === value);
}
