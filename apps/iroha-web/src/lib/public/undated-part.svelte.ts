import { createAsyncResource } from "$lib/asyncResource.svelte";
import { UNDATED_SCOPE, publicPartPath } from "./scope";

/**
 * One media family's undated rows: `/public/v1/<part>?year=undated`, fetched
 * the first time the group holding them is opened. The loading/error/ready
 * bookkeeping is the project's async resource, not a hand-rolled flag, so a
 * second open never refetches and a slow first response cannot be shown as a
 * failure.
 */
export function createUndatedPart<T>(part: string) {
  const resource = createAsyncResource<T[]>();
  function requested(): boolean {
    return resource.ready || resource.loading || resource.error !== null;
  }
  return {
    get rows(): T[] {
      return resource.data ?? [];
    },
    get loading(): boolean {
      return resource.loading;
    },
    get failed(): boolean {
      return resource.error !== null;
    },
    ensure() {
      if (requested()) return;
      void resource.run(async () => {
        const response = await fetch(publicPartPath(part, UNDATED_SCOPE));
        if (!response.ok) throw new Error(`${part} undated list unavailable.`);
        const list = (await response.json()) as T[];
        return Array.isArray(list) ? list : [];
      });
    },
  };
}

export type UndatedPart<T> = ReturnType<typeof createUndatedPart<T>>;
