import { browser } from "$app/env";
import type { RouteFeatureCollection } from "$lib/public/types";
import { publicPartPath } from "$lib/public/scope";

// The archive's route geometry is one part, fetched when a route panel is near
// the viewport or a record is opened, and refetched when the year changes.
export function createRoutesPart(scope: () => string) {
  let routes = $state<RouteFeatureCollection>({
    type: "FeatureCollection",
    features: [],
  });
  let routesLoading = $state(true);
  let routesSectionEl = $state<HTMLElement>();
  let requested = false;
  // A slow response for an abandoned year must not overwrite a newer one.
  let generation = 0;

  function load() {
    const mine = ++generation;
    void fetch(publicPartPath("routes", scope()))
      .then((r) => {
        if (!r.ok) throw new Error("routes part unavailable");
        return r.json() as Promise<RouteFeatureCollection>;
      })
      .then((r) => {
        if (mine !== generation) return;
        routes = r;
        routesLoading = false;
      })
      .catch(() => {
        if (mine !== generation) return;
        routesLoading = false;
      });
  }

  function ensureLoaded() {
    if (requested) return;
    requested = true;
    void load();
  }

  // A year change drops the year's geometry. A part the reader has already
  // asked for — the section was visible, or a record was opened — loads the
  // new year at once and stays requested: the observer disconnected after its
  // first hit and the archive stays mounted across a year change (01adf2d7),
  // so waiting for a re-observe would leave the next switch loading forever.
  function reset() {
    routes = { type: "FeatureCollection", features: [] };
    routesLoading = true;
    if (requested) void load();
  }

  $effect(() => {
    const el = routesSectionEl;
    if (!el || !browser) return;
    if (typeof IntersectionObserver === "undefined") {
      ensureLoaded();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          ensureLoaded();
          observer.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  });

  return {
    ensureLoaded,
    reset,
    get routes() {
      return routes;
    },
    get routesLoading() {
      return routesLoading;
    },
    get routesSectionEl() {
      return routesSectionEl;
    },
    set routesSectionEl(value: HTMLElement | undefined) {
      routesSectionEl = value;
    },
  };
}
