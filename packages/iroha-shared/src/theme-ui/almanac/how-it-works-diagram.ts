// The two "How it works" diagram specs (slice 74): the end-to-end pipeline
// and the source-priority dataflow, as typed DiagramSpec data. The routes
// are hand-placed so no two edges cross; every box, label, pill and rule
// stays public-safe (no hosts, no cluster names, no credential words) and
// truthful to docs/import-pipeline.md and docs/public-site-publishing.md.
// Re-exported through how-it-works.ts.
import type {
  DiagramEdge,
  DiagramNode,
  DiagramSpec,
  OrthoRoute,
} from "./how-it-works";

/** A horizontal-then-vertical elbow riding the x=mid corridor. */
const hvh = (mid: number, entryOffset?: number): OrthoRoute => ({
  via: "hvh",
  mid,
  entryOffset,
});
/** A vertical-then-horizontal elbow riding the y=mid corridor. */
const vhv = (
  mid: number,
  entryOffset?: number,
  exitOffset?: number,
): OrthoRoute => ({ via: "vhv", mid, entryOffset, exitOffset });

/** Diagram 1 — the end-to-end pipeline: five lane headers, nine nodes, two
 * dashed trust boundaries, and a dashed idempotent-replay return loop that
 * rides the corridor between the canonical row and the private cockpit.
 * The horizontal column gaps are sized to their widest pill plus clearance,
 * so every pill label sits inside open corridor, never behind a box. */
export function pipelineSpec(): DiagramSpec {
  const nodes: DiagramNode[] = [
    {
      id: "src-apple-health",
      tag: "NATIVE",
      label: "Apple Health",
      sublabel: "Periodic full export",
      tone: "source",
      stage: 0,
      x: 24, y: 56, w: 176, h: 52,
      summary:
        "The native Apple Health export zip arrives periodically and carries the fullest history, so its observations lead every reconciliation.",
      rules: [
        "A full export is a complete snapshot for the categories it carries",
        "Native observations lead cross-source reconciliation",
      ],
      contract: "Receipted upload",
    },
    {
      id: "src-hae",
      tag: "DAILY",
      label: "Health Auto Export",
      sublabel: "Automated JSON intake",
      tone: "source",
      stage: 0,
      x: 24, y: 128, w: 176, h: 52,
      summary:
        "Health Auto Export posts a small daily JSON intake that keeps the archive current between full exports.",
      rules: ["Automated daily intake", "Fills only compatible missing fields"],
    },
    {
      id: "src-media-gpx",
      tag: "UPLOAD",
      label: "GPX & media",
      sublabel: "Routes · watch · reading",
      tone: "source",
      stage: 0,
      x: 24, y: 200, w: 176, h: 52,
      summary:
        "GPX route files upload by hand, while AniList, Bangumi and WeRead reading progress arrive through scheduled syncs.",
      rules: [
        "Routes arrive as GPX files",
        "Watch history from AniList and Bangumi",
        "Reading progress from WeRead",
      ],
    },
    {
      id: "raw-evidence",
      tag: "RECEIPT",
      label: "Raw evidence",
      sublabel: "Checksums · parser version",
      tone: "evidence",
      stage: 1,
      x: 328, y: 128, w: 176, h: 52,
      summary:
        "Every upload is receipted with its checksum and parsed at a recorded parser version; the raw bytes stay only for a bounded window.",
      rules: [
        "A checksum receipt per upload",
        "The parser version is recorded",
        "Bytes purge after a bounded window; the evidence chain stays",
      ],
      contract: "Idempotent replay",
    },
    {
      id: "canonical-store",
      tag: "NORMALIZED",
      label: "Canonical store",
      sublabel: "One row per record",
      tone: "canonical",
      stage: 2,
      x: 640, y: 128, w: 176, h: 52,
      summary:
        "Compatible observations reconcile into one normalized record per activity, sleep night or work, preferring the native source and keeping field-level provenance.",
      rules: [
        "Prefers the native observation over the daily intake",
        "Backfills only compatible missing fields",
        "Field-level provenance and owner selections are preserved",
      ],
      contract: "Provenance kept",
    },
    {
      id: "private-cockpit",
      tag: "PRIVATE",
      label: "Private cockpit",
      sublabel: "The owner's own views",
      tone: "private",
      stage: 2,
      x: 640, y: 228, w: 176, h: 52,
      summary:
        "The private cockpit reads the canonical store directly; nothing behind this boundary is ever served to the public site.",
      rules: [
        "Reads the canonical store directly",
        "Never reachable through the public API",
      ],
    },
    {
      id: "privacy-gate",
      tag: "SANITIZE",
      label: "Privacy gate",
      sublabel: "Validate before serve",
      tone: "privacy",
      stage: 3,
      x: 904, y: 86, w: 176, h: 52,
      summary:
        "The privacy gate strips notes, exact times and private tables, trims the ends of every route, and rounds coordinates before anything is published.",
      rules: [
        "Drops the first and last 200 m of each route",
        "Omits tracks under 400 m",
        "Rounds coordinates to five decimals",
      ],
      contract: "Validated snapshot",
    },
    {
      id: "snapshot-cache",
      tag: "CACHE",
      label: "Snapshot cache",
      sublabel: "Anonymous read API",
      tone: "privacy",
      stage: 3,
      x: 904, y: 170, w: 176, h: 52,
      summary:
        "A validated snapshot of the sanitized projection is cached and served through an anonymous, read-only API.",
      rules: [
        "Served only after the schema and privacy validation pass",
        "Anonymous reads, GET only",
      ],
    },
    {
      id: "this-archive",
      tag: "HERE",
      label: "This archive",
      sublabel: "The page you read",
      tone: "public",
      stage: 4,
      x: 1192, y: 128, w: 176, h: 52,
      summary:
        "Every tab, figure and list on this page is drawn live from that public projection.",
      rules: [
        "One calendar year per part",
        "Scores publish as aggregate buckets only",
      ],
      contract: "Public projection",
    },
  ];
  const edges: DiagramEdge[] = [
    { id: "e-apple-raw", from: "src-apple-health", to: "raw-evidence", kind: "primary", label: "periodic export", route: hvh(264, -14) },
    { id: "e-hae-raw", from: "src-hae", to: "raw-evidence", kind: "async", label: "daily intake", route: hvh(264) },
    { id: "e-media-raw", from: "src-media-gpx", to: "raw-evidence", kind: "async", label: "uploads & syncs", route: hvh(264, 14) },
    { id: "e-raw-canonical", from: "raw-evidence", to: "canonical-store", kind: "primary", label: "parser version", route: hvh(572) },
    { id: "e-canonical-cockpit", from: "canonical-store", to: "private-cockpit", kind: "primary", route: vhv(204, undefined, 56) },
    { id: "e-canonical-gate", from: "canonical-store", to: "privacy-gate", kind: "privacy", label: "sanitize", route: hvh(860) },
    { id: "e-gate-cache", from: "privacy-gate", to: "snapshot-cache", kind: "privacy", route: vhv(152) },
    { id: "e-cache-archive", from: "snapshot-cache", to: "this-archive", kind: "privacy", label: "public read", route: hvh(1136) },
    { id: "e-replay", from: "canonical-store", to: "raw-evidence", kind: "async", label: "idempotent replay", dashed: true, route: vhv(210, undefined, -72) },
  ];
  return {
    ariaLabel: "The archive pipeline from sources to this page",
    width: 1392,
    height: 316,
    lanes: ["Sources", "Intake", "Canonical", "Projection", "Archive"],
    headers: [112, 416, 728, 992, 1280].map((x, lane) => ({
      x,
      y: 24,
      text: `0${lane + 1} ${["SOURCES", "INTAKE", "CANONICAL", "PROJECTION", "ARCHIVE"][lane]}`,
    })),
    nodes,
    edges,
    boundaries: [
      {
        id: "private-vault",
        label: "PRIVATE VAULT & PROCESSING",
        wraps: ["raw-evidence", "canonical-store", "private-cockpit"],
        padBottom: 8,
      },
      {
        id: "public-read",
        label: "PUBLIC READ BOUNDARY · /public/v1",
        wraps: ["privacy-gate", "snapshot-cache", "this-archive"],
      },
    ],
  };
}

/** Diagram 2 — source priority and the privacy boundary: how the three
 * families reconcile into one canonical record, and what the gate removes
 * before the anonymous read API. */
export function prioritySpec(): DiagramSpec {
  const nodes: DiagramNode[] = [
    {
      id: "prio-apple-health",
      tag: "P1",
      label: "Apple Health",
      sublabel: "Native · leads",
      tone: "source",
      stage: 0,
      x: 24, y: 48, w: 200, h: 52,
      summary:
        "The native export holds the highest priority: when a native observation and a daily-intake observation agree on identity, the native one leads.",
      rules: ["Prefers the native observation regardless of import order"],
      contract: "Highest priority",
    },
    {
      id: "prio-hae",
      tag: "P2",
      label: "Health Auto Export",
      sublabel: "Daily · backfills",
      tone: "source",
      stage: 0,
      x: 24, y: 124, w: 200, h: 52,
      summary:
        "The daily intake keeps the archive current and fills only the gaps whose meaning, unit, time scope and identity are compatible.",
      rules: ["An explicit zero is a value, not a missing field"],
    },
    {
      id: "prio-gpx-media",
      tag: "SYNC",
      label: "GPX & media",
      sublabel: "Routes · watch · reading",
      tone: "source",
      stage: 0,
      x: 24, y: 200, w: 200, h: 52,
      summary:
        "GPX routes and the watch and reading sources join the same reconciliation when their identity matches a canonical record.",
      rules: ["Watch history joins by its own identity, never by date alone"],
    },
    {
      id: "prio-reconcile",
      tag: "PICK",
      label: "Reconciliation",
      sublabel: "Prefer native, backfill gaps",
      tone: "canonical",
      stage: 1,
      x: 376, y: 124, w: 200, h: 52,
      summary:
        "Matching observations from every family reconcile into one record; the native source wins, and provenance records who supplied each field.",
      rules: [
        "One canonical record per activity, sleep night or work",
        "Every field keeps its source receipt",
      ],
      contract: "Field provenance",
    },
    {
      id: "prio-canonical",
      tag: "ROW",
      label: "Canonical record",
      sublabel: "One normalized row",
      tone: "canonical",
      stage: 2,
      x: 712, y: 124, w: 200, h: 52,
      summary:
        "The reconciled row is the private truth of the archive; the public projection is derived from it, never the other way around.",
      rules: ["Canonical rows are the projection's authority"],
    },
    {
      id: "prio-public-v1",
      tag: "GET",
      label: "/public/v1",
      sublabel: "Anonymous read API",
      tone: "public",
      stage: 3,
      x: 1024, y: 124, w: 200, h: 52,
      summary:
        "Only what the privacy gate kept reaches this API: rounded routes, day-precision dates, aggregate buckets and public rows.",
      rules: [
        "Route ends trimmed and coordinates rounded",
        "One calendar year per part",
      ],
      contract: "Validated before serve",
    },
  ];
  const edges: DiagramEdge[] = [
    { id: "pe-apple", from: "prio-apple-health", to: "prio-reconcile", kind: "primary", label: "native first", route: hvh(300, -14) },
    { id: "pe-hae", from: "prio-hae", to: "prio-reconcile", kind: "async", label: "backfill gaps", route: hvh(300) },
    { id: "pe-media", from: "prio-gpx-media", to: "prio-reconcile", kind: "async", label: "merge by identity", route: hvh(300, 14) },
    { id: "pe-reconcile-row", from: "prio-reconcile", to: "prio-canonical", kind: "primary", label: "field provenance", route: hvh(644) },
    { id: "pe-row-public", from: "prio-canonical", to: "prio-public-v1", kind: "privacy", label: "strip & round", route: hvh(968) },
  ];
  return {
    ariaLabel:
      "How source priority reconciles into one canonical record, and what the privacy gate publishes",
    width: 1248,
    height: 300,
    lanes: ["Priority", "Reconcile", "Canonical", "Publish"],
    nodes,
    edges,
    boundaries: [],
  };
}
