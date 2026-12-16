import { describe, expect, it } from "vitest";
import {
  HOW_IT_WORKS_TAB,
  boundaryRect,
  buildOrthogonalPath,
  connectedNeighborhood,
  edgePillRect,
  howItWorksStages,
  pipelineSpec,
  prioritySpec,
  privacyDispositions,
  type DiagramSpec,
} from "./how-it-works";

// Nothing private may reach the public page: no machine names, no cluster
// names, no local hostnames, no credential words, no addresses, and no
// internal project names — the reading gateway is named by what the reader
// recognizes, not by what it is called here.
const PRIVATE_PATTERN =
  /(harus|k3s|\.local|tailscale|token|password|@|drifter)/i;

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
    const sources =
      stages.find((stage) => stage.id === "sources")?.sentence ?? "";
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

/** Every user-visible string the two diagrams and the ledger carry. */
function diagramStrings(spec: DiagramSpec): string[] {
  const strings = [spec.ariaLabel, ...spec.lanes];
  for (const header of spec.headers ?? []) strings.push(header.text);
  for (const node of spec.nodes) {
    strings.push(node.tag, node.label, node.sublabel, node.summary);
    strings.push(...node.rules);
    if (node.contract) strings.push(node.contract);
  }
  for (const edge of spec.edges) if (edge.label) strings.push(edge.label);
  for (const boundary of spec.boundaries) strings.push(boundary.label);
  return strings;
}

/** The three straight segments one orthogonal route draws. Zero-length
 * elbows (a straight-line route) collapse away. */
function routeSegments(path: string): [number, number, number, number][] {
  const points = path
    .split(" L ")
    .map((part) => part.replace("M ", "").split(" ").map(Number));
  const segments: [number, number, number, number][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    if (x1 !== x2 || y1 !== y2) {
      segments.push([x1, y1, x2, y2]);
    }
  }
  return segments;
}

function segmentsIntersect(
  a: [number, number, number, number],
  b: [number, number, number, number],
): boolean {
  const [ax1, ay1, ax2, ay2] = a;
  const [bx1, by1, bx2, by2] = b;
  const denominator = (ax2 - ax1) * (by2 - by1) - (ay2 - ay1) * (bx2 - bx1);
  if (denominator === 0) {
    // Parallel: they meet only when collinear AND positively overlapping.
    const aVertical = ax1 === ax2;
    if (aVertical !== (bx1 === bx2)) return false;
    if (aVertical) {
      if (ax1 !== bx1) return false;
      const lo = Math.max(Math.min(ay1, ay2), Math.min(by1, by2));
      const hi = Math.min(Math.max(ay1, ay2), Math.max(by1, by2));
      return lo < hi;
    }
    if (ay1 !== by1) return false;
    const lo = Math.max(Math.min(ax1, ax2), Math.min(bx1, bx2));
    const hi = Math.min(Math.max(ax1, ax2), Math.max(bx1, bx2));
    return lo < hi;
  }
  const t =
    ((bx1 - ax1) * (by2 - by1) - (by1 - ay1) * (bx2 - bx1)) / denominator;
  const u =
    ((bx1 - ax1) * (ay2 - ay1) - (by1 - ay1) * (ax2 - ax1)) / denominator;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

describe("how-it-works diagrams", () => {
  const specs = [pipelineSpec(), prioritySpec()];

  it("keeps every diagram string public-safe and parser-truthful", () => {
    const strings = [
      ...specs.flatMap(diagramStrings),
      ...privacyDispositions().flatMap((d) => [d.label, d.note]),
      ...howItWorksStages().flatMap((s) => [s.label, s.sentence]),
    ];
    expect(strings.length).toBeGreaterThan(50);
    for (const text of strings) {
      expect(text, JSON.stringify(text)).not.toMatch(PRIVATE_PATTERN);
      expect(text, JSON.stringify(text)).not.toMatch(/\bFIT\b/);
      expect(text, JSON.stringify(text)).not.toMatch(/\bTCX\b/);
    }
  });

  it("names the real sources somewhere in the diagrams", () => {
    const all = specs.flatMap(diagramStrings).join(" ");
    for (const name of [
      "Apple Health",
      "Health Auto Export",
      "GPX",
      "AniList",
      "Bangumi",
      "WeRead",
    ]) {
      expect(all).toContain(name);
    }
  });

  it("wires every edge and boundary to nodes that exist", () => {
    for (const spec of specs) {
      const ids = new Set(spec.nodes.map((node) => node.id));
      expect(ids.size).toBe(spec.nodes.length);
      for (const edge of spec.edges) {
        expect(ids.has(edge.from), edge.id).toBe(true);
        expect(ids.has(edge.to), edge.id).toBe(true);
        expect(edge.from, edge.id).not.toBe(edge.to);
      }
      for (const boundary of spec.boundaries) {
        for (const wrapped of boundary.wraps) {
          expect(ids.has(wrapped), boundary.id).toBe(true);
        }
        expect(() => boundaryRect(spec, boundary)).not.toThrow();
      }
    }
  });

  it("fits every desktop box inside its viewBox with room to breathe", () => {
    for (const spec of specs) {
      for (const node of spec.nodes) {
        expect(node.x, node.id).toBeGreaterThanOrEqual(8);
        expect(node.y, node.id).toBeGreaterThanOrEqual(8);
        expect(node.x + node.w, node.id).toBeLessThanOrEqual(spec.width - 8);
        expect(node.y + node.h, node.id).toBeLessThanOrEqual(spec.height - 8);
      }
      for (const boundary of spec.boundaries) {
        const rect = boundaryRect(spec, boundary);
        expect(rect.x, boundary.id).toBeGreaterThanOrEqual(0);
        expect(rect.y, boundary.id).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.w, boundary.id).toBeLessThanOrEqual(spec.width);
        expect(rect.y + rect.h, boundary.id).toBeLessThanOrEqual(spec.height);
      }
    }
  });

  it("keeps desktop node boxes apart and covers every id once", () => {
    for (const spec of specs) {
      const sorted = [...spec.nodes].sort((a, b) => a.x - b.x || a.y - b.y);
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          const a = sorted[i];
          const b = sorted[j];
          const gapX = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
          const gapY = Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
          const clear = gapX >= 8 || gapY >= 8;
          expect(clear, `${a.id} overlaps ${b.id}`).toBe(true);
        }
      }
    }
  });

  it("routes each edge orthogonally from box edge to box edge", () => {
    for (const spec of specs) {
      const byId = new Map(spec.nodes.map((node) => [node.id, node]));
      for (const edge of spec.edges) {
        const path = buildOrthogonalPath(
          byId.get(edge.from)!,
          byId.get(edge.to)!,
          edge.route,
        );
        for (const [x1, y1, x2, y2] of routeSegments(path)) {
          expect(x1 === x2 || y1 === y2, `${edge.id} bends diagonally`).toBe(
            true,
          );
        }
        const [sx, sy] = path
          .replace("M ", "")
          .split(" L ")[0]
          .split(" ")
          .map(Number);
        const points = path.split(" L ");
        const [ex, ey] = points[points.length - 1].split(" ").map(Number);
        const from = byId.get(edge.from)!;
        const to = byId.get(edge.to)!;
        const onBox = (
          x: number,
          y: number,
          box: { x: number; y: number; w: number; h: number },
        ) =>
          x >= box.x &&
          x <= box.x + box.w &&
          y >= box.y &&
          y <= box.y + box.h &&
          (x === box.x ||
            x === box.x + box.w ||
            y === box.y ||
            y === box.y + box.h);
        expect(onBox(sx, sy, from), `${edge.id} leaves from a wall`).toBe(true);
        expect(onBox(ex, ey, to), `${edge.id} lands on a wall`).toBe(true);
      }
    }
  });

  it("draws the desktop board with zero edge crossings", () => {
    for (const spec of specs) {
      const byId = new Map(spec.nodes.map((node) => [node.id, node]));
      const perEdge = spec.edges.map((edge) => ({
        id: edge.id,
        segments: routeSegments(
          buildOrthogonalPath(
            byId.get(edge.from)!,
            byId.get(edge.to)!,
            edge.route,
          ),
        ),
      }));
      for (let i = 0; i < perEdge.length; i++) {
        for (let j = i + 1; j < perEdge.length; j++) {
          for (const a of perEdge[i].segments) {
            for (const b of perEdge[j].segments) {
              expect(
                segmentsIntersect(a, b),
                `${perEdge[i].id} crosses ${perEdge[j].id}`,
              ).toBe(false);
            }
          }
        }
      }
    }
  });

  it("frames each boundary around exactly its wrapped boxes", () => {
    const spec = pipelineSpec();
    const vault = spec.boundaries.find((b) => b.id === "private-vault")!;
    const vaultRect = boundaryRect(spec, vault);
    for (const id of vault.wraps) {
      const node = spec.nodes.find((n) => n.id === id)!;
      expect(node.x).toBeGreaterThanOrEqual(vaultRect.x);
      expect(node.x + node.w).toBeLessThanOrEqual(vaultRect.x + vaultRect.w);
      expect(node.y).toBeGreaterThanOrEqual(vaultRect.y);
      expect(node.y + node.h).toBeLessThanOrEqual(vaultRect.y + vaultRect.h);
    }
    const outside = spec.nodes.find((n) => n.id === "src-apple-health")!;
    expect(outside.x + outside.w).toBeLessThan(vaultRect.x);
    // The frame keeps headroom below the vault's lowest node.
    const cockpit = spec.nodes.find((n) => n.id === "private-cockpit")!;
    expect(vaultRect.y + vaultRect.h).toBeGreaterThan(
      cockpit.y + cockpit.h + 12,
    );
  });

  it("keeps every edge pill clear of every node box and boundary title", () => {
    for (const spec of specs) {
      const byId = new Map(spec.nodes.map((node) => [node.id, node]));
      // The titles render at each frame's top-left as a 10px tracked mono
      // label; estimate their boxes generously (8.2px per glyph) so the
      // assertion holds even a little wider than the drawn text.
      const titleBoxes = spec.boundaries.map((boundary) => {
        const rect = boundaryRect(spec, boundary);
        return {
          id: boundary.id,
          x: rect.x + 12,
          y: rect.y + 4,
          w: boundary.label.length * 8.2,
          h: 14,
        };
      });
      const pad = 2;
      for (const edge of spec.edges) {
        if (!edge.label) continue;
        const pill = edgePillRect(
          byId.get(edge.from)!,
          byId.get(edge.to)!,
          edge.route,
          edge.label,
        );
        const px1 = pill.x - pad;
        const py1 = pill.y - pad;
        const px2 = pill.x + pill.w + pad;
        const py2 = pill.y + pill.h + pad;
        for (const node of spec.nodes) {
          const clipped =
            px1 < node.x + node.w &&
            px2 > node.x &&
            py1 < node.y + node.h &&
            py2 > node.y;
          expect(clipped, `${edge.id} pill clips ${node.id}`).toBe(false);
        }
        for (const title of titleBoxes) {
          const covered =
            px1 < title.x + title.w &&
            px2 > title.x &&
            py1 < title.y + title.h &&
            py2 > title.y;
          expect(
            covered,
            `${edge.id} pill covers the ${title.id} title`,
          ).toBe(false);
        }
      }
    }
  });

  it("routes every edge segment through no node box interior", () => {
    for (const spec of specs) {
      const byId = new Map(spec.nodes.map((node) => [node.id, node]));
      // Half a pixel of slack: an edge may touch the box wall it leaves or
      // enters, but no segment may run through any box's interior — the
      // endpoint boxes included. A same-row return loop that picks its
      // walls off the other box's centre fires straight through both, and
      // this is the assertion that catches it.
      const eps = 0.5;
      for (const edge of spec.edges) {
        const path = buildOrthogonalPath(
          byId.get(edge.from)!,
          byId.get(edge.to)!,
          edge.route,
        );
        for (const [x1, y1, x2, y2] of routeSegments(path)) {
          for (const node of spec.nodes) {
            const through =
              x1 === x2
                ? x2 > node.x + eps &&
                  x2 < node.x + node.w - eps &&
                  Math.max(y1, y2) > node.y + eps &&
                  Math.min(y1, y2) < node.y + node.h - eps
                : y1 === y2
                  ? y2 > node.y + eps &&
                    y2 < node.y + node.h - eps &&
                    Math.max(x1, x2) > node.x + eps &&
                    Math.min(x1, x2) < node.x + node.w - eps
                  : true; // non-orthogonal segments fail the routing test
            expect(through, `${edge.id} cuts through ${node.id}`).toBe(false);
          }
        }
      }
    }
  });

  it("traces direct neighborhoods along the edges", () => {
    const spec = pipelineSpec();
    const raw = connectedNeighborhood(spec, "raw-evidence");
    expect(raw.upstream.map((node) => node.id)).toEqual([
      "src-apple-health",
      "src-hae",
      "src-media-gpx",
      "canonical-store", // the dashed replay loop returns here
    ]);
    expect(raw.downstream.map((node) => node.id)).toEqual(["canonical-store"]);

    const gate = connectedNeighborhood(spec, "privacy-gate");
    expect(gate.upstream.map((node) => node.id)).toEqual(["canonical-store"]);
    expect(gate.downstream.map((node) => node.id)).toEqual(["snapshot-cache"]);

    const nowhere = connectedNeighborhood(spec, "not-a-node");
    expect(nowhere.upstream).toEqual([]);
    expect(nowhere.downstream).toEqual([]);
  });

  it("splits the privacy ledger into kept and stripped sides", () => {
    const ledger = privacyDispositions();
    const kept = ledger.filter((d) => d.kind === "kept");
    const stripped = ledger.filter((d) => d.kind === "stripped");
    expect(kept.length).toBeGreaterThan(2);
    expect(stripped.length).toBeGreaterThan(2);
    expect(kept.every((d) => d.note.trim().endsWith("."))).toBe(true);
    expect(stripped.some((d) => /200 m/.test(d.note))).toBe(true);
    expect(stripped.some((d) => /400 m/.test(d.note))).toBe(true);
  });
});
