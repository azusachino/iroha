import { PAGE_PERIOD_DEFAULTS } from "@iroha/shared/format/period";

// The manual's content: the page map and the principles it states. Text only,
// so the route file is layout.
export type PageGuide = {
  name: string;
  href: string;
  question: string;
  chart: string;
  detail: string;
  period: string;
};

export const pageGuides: PageGuide[] = [
  {
    name: "Today",
    href: "/",
    question: "What did today contain?",
    chart: "Daily signal, rings, and a chronological cross-domain read.",
    detail: "A date-level cockpit linking movement, night, health, and media.",
    period: "Current day",
  },
  {
    name: "Overview",
    href: "/overview",
    question: "What is the latest shape of my data?",
    chart: "Cross-domain headline cards and the latest meaningful records.",
    detail: "A doorway into domains, not a second data store or a scorecard.",
    period: "Latest available day",
  },
  {
    name: "Motion",
    href: "/motion",
    question: "How did I move, and how is it changing?",
    chart: "Activity totals, trend comparison, and an ECharts metric view.",
    detail:
      "Rows open on click to route, laps, source, and exact activity facts.",
    period: PAGE_PERIOD_DEFAULTS.motion,
  },
  {
    name: "Night",
    href: "/night",
    question: "How did the night unfold?",
    chart: "Sleep architecture, monthly comparison, and stage composition.",
    detail:
      "Click any row or date to inspect every canonical sleep-stage interval.",
    period: PAGE_PERIOD_DEFAULTS.night,
  },
  {
    name: "Library",
    href: "/library",
    question: "What have I collected and returned to?",
    chart: "Collection coverage, progress, and history across media types.",
    detail: "A lifetime catalogue with item-level history and provenance.",
    period: PAGE_PERIOD_DEFAULTS.library,
  },
  {
    name: "Expenses",
    href: "/expenses",
    question: "Where did the month go?",
    chart:
      "Category color, daily flow, currency totals, and monthly comparison.",
    detail:
      "The canonical expense ledger is read-only here; mutations use the API.",
    period: PAGE_PERIOD_DEFAULTS.expenses,
  },
  {
    name: "Patterns",
    href: "/patterns",
    question: "What repeats across my days?",
    chart: "Small multiples, rings, and daily/monthly/yearly aggregation.",
    detail:
      "Missing observations stay missing; a gap is not silently turned into zero.",
    period: PAGE_PERIOD_DEFAULTS.patterns,
  },
  {
    name: "Reports",
    href: "/reports",
    question: "What changed this month?",
    chart: "Comparison first: trend, incline/decline, and domain charts.",
    detail: "The exact rows and provenance sit below the visual summary.",
    period: PAGE_PERIOD_DEFAULTS.reports,
  },
  {
    name: "To-go",
    href: "/to-go",
    question: "What needs attention next?",
    chart: "Tasks and background work, separate from domain evidence.",
    detail: "Operational convenience; it does not own personal domain records.",
    period: "No period",
  },
  {
    name: "Admin",
    href: "/admin",
    question: "Is the cockpit healthy and what is it doing?",
    chart: "Health, metric catalog, and grouped execution kinds.",
    detail:
      "Read-only operations view; repeated executions are summarized by kind.",
    period: "No period",
  },
];

export const principles = [
  [
    "Canonical first",
    "Every source is normalized into Iroha records with canonical dates, units, and provenance.",
  ],
  [
    "Chart first",
    "A visual answers the page question before the exact ledger and export details.",
  ],
  [
    "Evidence below",
    "Rows, intervals, source brands, and raw references remain available for verification.",
  ],
  [
    "Gaps are data",
    "Unknown, unavailable, and zero are different states and are rendered differently.",
  ],
];
