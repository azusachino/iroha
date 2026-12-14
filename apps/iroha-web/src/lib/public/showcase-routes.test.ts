import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoutesPart } from "./showcase-routes.svelte";
import type { RouteFeatureCollection } from "./types";

// The archive refetches its route part when the year changes (iroha#285): the
// new year's part loads at once once the reader has seen the map, and a slow
// response for an abandoned year must not overwrite the newer one — the same
// generation guard lazy-part.svelte.ts uses.
function routesFor(city: string): RouteFeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: [
            [0, 0],
            [0.01, 0.01],
          ],
        },
        properties: { sport_type: "run", year: "2026", city },
      },
    ],
  };
}

function deferredPart(city: string) {
  let resolve!: (value: { ok: boolean; json: () => Promise<unknown> }) => void;
  const promise = new Promise<{ ok: boolean; json: () => Promise<unknown> }>(
    (r) => (resolve = r),
  );
  return {
    promise,
    answer: () =>
      resolve({ ok: true, json: () => Promise.resolve(routesFor(city)) }),
  };
}

function stubFetch(
  first: ReturnType<typeof deferredPart>,
  second: ReturnType<typeof deferredPart>,
) {
  const fetchMock = vi
    .fn()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("createRoutesPart", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads the new year at once when a requested part is reset", async () => {
    const old = deferredPart("Berlin");
    const next = deferredPart("Tokyo");
    const fetchMock = stubFetch(old, next);
    let scope = "2026";
    const part = createRoutesPart(() => scope);
    part.ensureLoaded();
    scope = "2025";
    part.reset();
    expect(fetchMock).toHaveBeenLastCalledWith("/public/v1/routes?year=2025");
  });

  it("keeps loading on every later year switch, not only the first", async () => {
    const first = deferredPart("Berlin");
    const second = deferredPart("Tokyo");
    const third = deferredPart("Paris");
    const fetchMock = stubFetch(first, second);
    fetchMock.mockReturnValueOnce(third.promise);
    let scope = "2026";
    const part = createRoutesPart(() => scope);
    part.ensureLoaded();
    scope = "2025";
    part.reset();
    scope = "2024";
    part.reset();
    expect(fetchMock).toHaveBeenLastCalledWith("/public/v1/routes?year=2024");
    third.answer();
    await flush();
    expect(part.routes.features[0]?.properties.city).toBe("Paris");
  });

  it("does not let a late response for an abandoned year overwrite the current year", async () => {
    const old = deferredPart("Berlin");
    const next = deferredPart("Tokyo");
    stubFetch(old, next);
    let scope = "2026";
    const part = createRoutesPart(() => scope);
    part.ensureLoaded();
    scope = "2025";
    part.reset();
    // The newer year wins, even though the abandoned year's response lands
    // after it: the reset re-armed the request, so the old generation is stale.
    next.answer();
    await flush();
    expect(part.routes.features[0]?.properties.city).toBe("Tokyo");
    old.answer();
    await flush();
    expect(part.routes.features[0]?.properties.city).toBe("Tokyo");
    expect(part.routesLoading).toBe(false);
  });
});
