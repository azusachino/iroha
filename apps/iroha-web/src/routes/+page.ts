import type { PageLoad } from "./$types";
import type { Activity, Meta, Summary } from "$lib/public/types";
import { publicPartPath } from "$lib/public/scope";

export const ssr = false;
export const prerender = false;

// `satisfies` checks the load against PageLoad without widening its return
// type: an annotation would erase the object shape to Record<string, any>, and
// the showcase route re-exports this load, so its PageData would inherit that.
export const load = (async ({ fetch, url }) => {
  if (url.searchParams.has("date")) {
    return { isCockpit: true };
  }
  try {
    const get = async <T>(path: string, scope: string): Promise<T> => {
      const res = await fetch(publicPartPath(path, scope));
      if (!res.ok) {
        throw new Error("Public activity data is temporarily unavailable.");
      }
      return (await res.json()) as T;
    };
    // The year index comes first: every part is scoped, and there is no
    // "every year" request to fall back on.
    const scope = String(new Date().getFullYear());
    const [meta, summary, activities] = await Promise.all([
      get<Meta>("meta", scope),
      get<Summary>("summary", scope),
      get<Activity[]>("activities", scope),
    ]);
    return { summary, activities, meta, scope, isCockpit: false };
  } catch {
    return {
      isCockpit: false,
      error: "Public activity data is temporarily unavailable.",
    };
  }
}) satisfies PageLoad;
