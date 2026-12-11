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
  let pending: Promise<RouteFeatureCollection> | null = null;

  function ensureLoaded() {
    if (requested) return;
    requested = true;
    if (!pending) {
      pending = fetch(publicPartPath("routes", scope())).then(
        (r) => r.json() as Promise<RouteFeatureCollection>,
      );
    }
    pending
      .then((r) => {
        routes = r;
        routesLoading = false;
      })
      .catch(() => {
        routesLoading = false;
      });
  }

  // A year change drops the year's geometry and re-arms the one-shot request.
  function reset() {
    requested = false;
    pending = null;
    routes = { type: "FeatureCollection", features: [] };
    routesLoading = true;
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
