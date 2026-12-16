// The "How it works" tab's stage data (issue #292): the archive's pipeline
// as typed content, so the tab the owner asked for is data, not markup, and
// the sentences stay unit-testable against the owning docs. Each sentence
// must remain true to docs/import-pipeline.md ("Supported Sources",
// "Cross-source selection and reconciliation") and docs/public-site-publishing.md
// ("Pipeline", "What is public", "Scope: one calendar year per part"), and
// quote nothing private: no hosts, no cluster names, no tokens.
//
// Slice 74 adds the Archify-style diagram layer on the same truth: the
// diagram types and pure helpers live here; the two DiagramSpec literals
// live in how-it-works-diagram.ts and are re-exported from this module, so
// every consumer keeps importing from "./how-it-works".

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

/** The tone family a diagram node belongs to; each maps to one Almanac
 * token so light and dark parity come from the theme, never a hex. */
export type DiagramVariant =
  "source" | "evidence" | "canonical" | "privacy" | "private" | "public";

/** The Almanac token each variant's 3px accent bar paints with. Values are
 * custom-property references, resolved by the theme per mode. */
export const DIAGRAM_TONES: Record<DiagramVariant, string> = {
  source: "var(--almanac-accent-2)",
  evidence: "var(--mark-amber)",
  canonical: "var(--mark-teal)",
  privacy: "var(--almanac-accent)",
  private: "var(--mark-violet)",
  public: "var(--sport-walk)",
};

/** How an edge travels: `primary` is the always-on path, `async` is a
 * scheduled or manual backfill, `privacy` is a step of the public gate. */
export type EdgeKind = "primary" | "async" | "privacy";

/** One node on the diagram: a desktop box, a lane, and the passport copy a
 * reader gets when they select it. Coordinates live in the SVG viewBox. */
export interface DiagramNode {
  id: string;
  /** A short mono tag drawn as a chip on the box. */
  tag: string;
  /** The node's serif label. */
  label: string;
  /** A one-line mono sublabel under the label. */
  sublabel: string;
  /** The accent tone family. */
  tone: DiagramVariant;
  /** The 0-based lane the mobile stack groups the node under. */
  stage: number;
  /** Desktop geometry: the box's top-left corner and size. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** The one plain sentence the Semantic Passport leads with. */
  summary: string;
  /** Passport rule lines, each a short truth from the owning docs. */
  rules: string[];
  /** A short contract badge, or undefined when the node pins no contract. */
  contract?: string;
}

/** The geometry an orthogonal route needs: which axis turns at `mid`, plus
 * where the path enters the target box relative to its centre. */
export interface OrthoRoute {
  /** `hvh` rides a vertical elbow at x=mid; `vhv` rides a horizontal at y=mid. */
  via: "hvh" | "vhv";
  /** The corridor coordinate the elbow rides. */
  mid: number;
  /** Offset from the target box's centre where the path enters. */
  entryOffset?: number;
  /** Offset from the source box's centre where the path leaves (vhv only). */
  exitOffset?: number;
}

/** An orthogonal edge between two nodes, by id. */
export interface DiagramEdge {
  id: string;
  from: string;
  to: string;
  kind: EdgeKind;
  /** The hand-placed orthogonal route the desktop board draws. */
  route: OrthoRoute;
  /** A short mono pill label riding the edge, or undefined for quiet edges. */
  label?: string;
  /** Dashed edges are return loops, not forward flow. */
  dashed?: boolean;
}

/** A dashed trust boundary framing a set of nodes. */
export interface DiagramBoundary {
  id: string;
  label: string;
  /** The node ids the frame wraps; its rect is derived from their boxes. */
  wraps: string[];
  /** Uniform padding around the wrapped boxes (default 16). */
  pad?: number;
  /** Extra headroom below the boxes, kept inside the frame. */
  padBottom?: number;
}

/** One whole diagram: nodes, edges, boundaries, and the copy around it. */
export interface DiagramSpec {
  /** The accessible name of the drawn board. */
  ariaLabel: string;
  /** The SVG viewBox size. */
  width: number;
  height: number;
  /** Lane names, indexed by a node's `stage`; drives the mobile headings. */
  lanes: string[];
  /** Optional mono stage headers drawn across the desktop board. */
  headers?: { x: number; y: number; text: string }[];
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  boundaries: DiagramBoundary[];
}

/** Route one orthogonal path between two boxes: out of the facing side,
 * one elbow on the `mid` corridor, into the facing side. Every segment
 * moves on one axis only, so the drawn edge is a true right-angle route. */
export function buildOrthogonalPath(
  from: { x: number; y: number; w: number; h: number },
  to: { x: number; y: number; w: number; h: number },
  route: OrthoRoute,
): string {
  if (route.via === "hvh") {
    const forward = to.x + to.w / 2 > from.x + from.w / 2;
    const x1 = forward ? from.x + from.w : from.x;
    const x2 = forward ? to.x : to.x + to.w;
    const y1 = from.y + from.h / 2;
    const y2 = to.y + to.h / 2 + (route.entryOffset ?? 0);
    return `M ${x1} ${y1} L ${route.mid} ${y1} L ${route.mid} ${y2} L ${x2} ${y2}`;
  }
  // The elbow rides the y=mid corridor, so each wall reads off the corridor
  // relative to that box's own centre — never off the other box. A same-row
  // return loop (e-replay) then leaves and enters through the horizontal
  // walls it actually faces, instead of firing straight through a box.
  const exitBelow = route.mid > from.y + from.h / 2;
  const y1 = exitBelow ? from.y + from.h : from.y;
  const enterBelow = route.mid > to.y + to.h / 2;
  const y2 = enterBelow ? to.y + to.h : to.y;
  const x1 = from.x + from.w / 2 + (route.exitOffset ?? 0);
  const x2 = to.x + to.w / 2 + (route.entryOffset ?? 0);
  return `M ${x1} ${y1} L ${x1} ${route.mid} L ${x2} ${route.mid} L ${x2} ${y2}`;
}

/** The mono pill's rectangle for one labeled edge: the same width the
 * component draws, centred on the elbow segment the route rides (the
 * vertical corridor for `hvh`, the horizontal one for `vhv`). Pure, so the
 * unit geometry tests can prove clearance against every node box and
 * boundary title before anything renders. */
export function edgePillRect(
  from: { x: number; y: number; w: number; h: number },
  to: { x: number; y: number; w: number; h: number },
  route: OrthoRoute,
  label: string,
): { x: number; y: number; w: number; h: number } {
  const w = label.length * 6.2 + 14;
  const h = 18;
  if (route.via === "hvh") {
    const cy =
      (from.y + from.h / 2 + (to.y + to.h / 2 + (route.entryOffset ?? 0))) / 2;
    return { x: route.mid - w / 2, y: cy - h / 2, w, h };
  }
  const cx =
    (from.x + from.w / 2 + (route.exitOffset ?? 0) +
      (to.x + to.w / 2 + (route.entryOffset ?? 0))) / 2;
  return { x: cx - w / 2, y: route.mid - h / 2, w, h };
}

/** One edge's render geometry: the orthogonal path plus, for labeled
 * edges, the pill rectangle (null when the edge is quiet). Pure, so the
 * unit tests assert the exact boxes the component renders. */
export interface DrawnEdge {
  edge: DiagramEdge;
  path: string;
  pill: { x: number; y: number; w: number; h: number } | null;
}

/** Map a spec's edges to the paths and pill boxes the desktop board draws. */
export function drawnEdgeGeometry(spec: DiagramSpec): DrawnEdge[] {
  const byId = new Map(spec.nodes.map((node) => [node.id, node]));
  return spec.edges.map((edge) => {
    const from = byId.get(edge.from)!;
    const to = byId.get(edge.to)!;
    return {
      edge,
      path: buildOrthogonalPath(from, to, edge.route),
      pill: edge.label ? edgePillRect(from, to, edge.route, edge.label) : null,
    };
  });
}

/** The node ids directly wired to `nodeId`: what it receives from, and what
 * it feeds into, in edge order. Unknown ids read as an empty neighborhood. */
export function connectedNeighborhood(
  spec: DiagramSpec,
  nodeId: string,
): { upstream: DiagramNode[]; downstream: DiagramNode[] } {
  const byId = new Map(spec.nodes.map((node) => [node.id, node]));
  const upstream: DiagramNode[] = [];
  const downstream: DiagramNode[] = [];
  for (const edge of spec.edges) {
    if (edge.to === nodeId) upstream.push(byId.get(edge.from)!);
    if (edge.from === nodeId) downstream.push(byId.get(edge.to)!);
  }
  return { upstream, downstream };
}

/** The dashed frame around one boundary's nodes: the union of their boxes,
 * padded, with headroom at the top for the frame's own mono label and any
 * requested corridor room below. */
export function boundaryRect(
  spec: DiagramSpec,
  boundary: DiagramBoundary,
): { x: number; y: number; w: number; h: number } {
  const boxes = boundary.wraps.map((id) =>
    spec.nodes.find((node) => node.id === id),
  );
  if (boxes.some((box) => box == null)) {
    throw new Error(`boundary ${boundary.id} wraps an unknown node`);
  }
  const pad = boundary.pad ?? 16;
  const labelBand = 22;
  const left = Math.min(...boxes.map((box) => box!.x));
  const right = Math.max(...boxes.map((box) => box!.x + box!.w));
  const top = Math.min(...boxes.map((box) => box!.y));
  const bottom = Math.max(...boxes.map((box) => box!.y + box!.h));
  return {
    x: left - pad,
    y: top - pad - labelBand,
    w: right - left + pad * 2,
    h: bottom - top + pad * 2 + labelBand + (boundary.padBottom ?? 0),
  };
}

/** One line of the privacy ledger: what the gate keeps, and what it trims
 * or strips entirely, each note true to docs/public-site-publishing.md. */
export interface PrivacyDisposition {
  kind: "kept" | "stripped";
  label: string;
  note: string;
}

/** The ledger entries, kept side first. */
export function privacyDispositions(): PrivacyDisposition[] {
  return [
    {
      kind: "kept",
      label: "Aggregate score buckets",
      note: "Scores publish as buckets only; no per-day score row is served.",
    },
    {
      kind: "kept",
      label: "Day-precision dates",
      note: "Started and finished dates publish at day precision, or not at all.",
    },
    {
      kind: "kept",
      label: "Rounded route lines",
      note: "Coordinates round to five decimals, about a metre of precision.",
    },
    {
      kind: "kept",
      label: "Public rows only",
      note: "Completed books and finished works; planning and paused rows stay private.",
    },
    {
      kind: "stripped",
      label: "Raw coordinates",
      note: "The first and last 200 m of every route are dropped; tracks under 400 m are omitted.",
    },
    {
      kind: "stripped",
      label: "Notes and private tables",
      note: "Private modules never reach the public API.",
    },
    {
      kind: "stripped",
      label: "Exact timestamps",
      note: "Anything finer than a day is stripped before serving.",
    },
    {
      kind: "stripped",
      label: "Raw source identifiers",
      note: "Only sanitized public identifiers are served; source receipts stay private.",
    },
  ];
}

// The diagram specs themselves live beside these types, in one data module
// per board; consumers keep importing them from this module.
export { pipelineSpec, prioritySpec } from "./how-it-works-diagram";
