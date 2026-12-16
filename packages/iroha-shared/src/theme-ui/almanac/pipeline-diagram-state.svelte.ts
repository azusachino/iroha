// The interaction state of one PipelineDiagram (slice 74): the variant
// lenses, the still/live motion choice, and the intent-trace selection the
// brief pins — hover previews a node's neighborhood, click (or Enter or
// Space) locks it, Escape or "Clear selection" resets, and the passport
// speaks the selected node's contract. Split out of the component so the
// view stays markup and the trace rules stay in one place; the runes keep
// their reactivity through the class instance.
import {
  connectedNeighborhood,
  type DiagramEdge,
  type DiagramSpec,
} from "./how-it-works";

/** The variant lenses: a lens lights only the edges of its kind (and the
 * nodes they touch); "All" shows the whole flow. */
export const LENSES = [
  { id: "all", label: "All", kinds: ["primary", "async", "privacy"] },
  { id: "primary", label: "Primary", kinds: ["primary"] },
  { id: "async", label: "Async / backfill", kinds: ["async"] },
  { id: "privacy", label: "Privacy gate", kinds: ["privacy"] },
] as const;
export type LensId = (typeof LENSES)[number]["id"];

/** The motion toggle: still by default; live animates the edge flow. */
export const MOTION = [
  { label: "Still", live: false },
  { label: "Live flow", live: true },
] as const;

export class PipelineDiagramState {
  // The spec is static per component instance, so the lazy `$derived`
  // bodies below may read it after the constructor has assigned it.
  #spec!: DiagramSpec;

  /** The active lens id. */
  lens = $state<LensId>("all");
  /** Whether the board animates its edge flow. */
  live = $state(false);
  /** Set at mount from prefers-reduced-motion; disables the live toggle. */
  reduced = $state(false);
  /** The hovered/focused node, cleared when the pointer or focus leaves. */
  previewId = $state<string | null>(null);
  /** The clicked/locked node, until Escape or "Clear selection". */
  lockedId = $state<string | null>(null);

  constructor(spec: DiagramSpec) {
    this.#spec = spec;
  }

  /** Preview first, lock second: what the passport and trace read. */
  activeId = $derived(this.lockedId ?? this.previewId);
  selected = $derived(
    this.#spec.nodes.find((n) => n.id === this.activeId) ?? null,
  );
  neighborhood = $derived(
    this.activeId ? connectedNeighborhood(this.#spec, this.activeId) : null,
  );
  #traced = $derived.by(() => {
    if (!this.activeId || !this.neighborhood) return null;
    const ids = new Set<string>([this.activeId]);
    for (const node of this.neighborhood.upstream) ids.add(node.id);
    for (const node of this.neighborhood.downstream) ids.add(node.id);
    return ids;
  });
  #visibleKinds = $derived(
    new Set(LENSES.find((option) => option.id === this.lens)!.kinds),
  );
  /** The mobile stack groups: one per lane that carries nodes. */
  stackGroups = $derived(
    this.#spec.lanes
      .map((lane, stage) => ({
        lane,
        stage,
        nodes: this.#spec.nodes.filter((node) => node.stage === stage),
      }))
      .filter((group) => group.nodes.length > 0),
  );

  /** A node dims when a trace excludes it, or when the active lens lights
   * no edge that touches it. */
  nodeDim(id: string): boolean {
    if (this.#traced) return !this.#traced.has(id);
    if (this.lens === "all") return false;
    return !this.#spec.edges.some(
      (edge) =>
        this.#visibleKinds.has(edge.kind) &&
        (edge.from === id || edge.to === id),
    );
  }
  /** An edge dims when its lens excludes it, or when a trace cuts it. */
  edgeDim(edge: DiagramEdge): boolean {
    if (!this.#visibleKinds.has(edge.kind)) return true;
    if (this.#traced) return !(this.#traced.has(edge.from) && this.#traced.has(edge.to));
    return false;
  }
  toggle(id: string): void {
    this.lockedId = this.lockedId === id ? null : id;
  }
  clear(): void {
    this.lockedId = null;
    this.previewId = null;
  }
  onNodeKey(event: KeyboardEvent, id: string): void {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.toggle(id);
    }
    if (event.key === "Escape") this.clear();
  }
  // Window-level Escape: after a passport jump chip moves focus off the
  // board, the selection must still clear.
  onWindowKey(event: KeyboardEvent): void {
    if (event.key === "Escape" && this.activeId != null) this.clear();
  }
}
