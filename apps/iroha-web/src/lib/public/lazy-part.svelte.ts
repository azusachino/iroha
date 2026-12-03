// One lazily fetched public part (`/public/v1/<part>`): fetched at most once,
// on the first `ensure()`, with the loading / unavailable / loaded states the
// archive tabs render.
export function createLazyPart<T>(path: string) {
  let items = $state<T[]>([]);
  let loading = $state(true);
  let unavailable = $state(false);
  let requested = false;

  return {
    get items() {
      return items;
    },
    get loading() {
      return loading;
    },
    get unavailable() {
      return unavailable;
    },
    ensure() {
      if (requested) return;
      requested = true;
      void fetch(path)
        .then(async (r) => {
          if (!r.ok) throw new Error("part unavailable");
          return (await r.json()) as T[];
        })
        .then((list) => {
          items = Array.isArray(list) ? list : [];
          loading = false;
        })
        .catch(() => {
          unavailable = true;
          loading = false;
        });
    },
  };
}
