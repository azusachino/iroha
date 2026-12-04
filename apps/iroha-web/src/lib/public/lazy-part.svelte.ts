// One lazily fetched public part (`/public/v1/<part>?year=<scope>`): fetched on
// the first `ensure()`, and again on `reload()` when the archive's year scope
// changes. The path is a getter so a reload reads the current scope instead of
// the one that was current when the part was created.
export function createLazyPart<T>(path: () => string) {
  let items = $state<T[]>([]);
  let loading = $state(true);
  let unavailable = $state(false);
  let requested = false;
  // A slow response for an abandoned year must not overwrite a newer one.
  let generation = 0;

  async function load() {
    const mine = ++generation;
    loading = true;
    unavailable = false;
    try {
      const response = await fetch(path());
      if (!response.ok) throw new Error("part unavailable");
      const list = (await response.json()) as T[];
      if (mine !== generation) return;
      items = Array.isArray(list) ? list : [];
      loading = false;
    } catch {
      if (mine !== generation) return;
      unavailable = true;
      loading = false;
    }
  }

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
      void load();
    },
    reload() {
      requested = true;
      void load();
    },
  };
}
