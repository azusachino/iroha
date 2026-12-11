import { browser } from "$app/env";
import { page } from "$app/state";
import type {
  Activity,
  ActivityDetail as ActivityDetailData,
} from "$lib/public/types";

// One public record opened from the archive. The detail is fetched per
// selection instead of shipping every activity's route and samplings up front.
export function createActivitySelection(options: {
  activities: () => Activity[];
  search: () => string;
}) {
  let selectedActivityId = $state<string | null>(
    browser
      ? new URLSearchParams(window.location.search).get("activity")
      : null,
  );
  const selectedActivity = $derived(
    options.activities().find((activity) => activity.id === selectedActivityId),
  );
  let selectedActivityDetail = $state<ActivityDetailData | undefined>();
  // Issue #116 review fix: list absence alone is not proof of not-found.
  // The notice is only confirmed by an actual 404 detail response for the
  // currently selected id; pending or failing reads keep the archive
  // fallback without a not-found claim, and the state is reset per selection
  // so a stale 404 can never carry into a new id.
  let confirmedMissingActivityId = $state<string | null>(null);

  $effect(() => {
    const id = selectedActivityId;
    selectedActivityDetail = undefined;
    confirmedMissingActivityId = null;
    if (!id) return;
    let cancelled = false;
    void fetch(`/public/v1/activities/${encodeURIComponent(id)}`)
      .then((res) => {
        if (cancelled) return undefined;
        if (res.status === 404) confirmedMissingActivityId = id;
        return res.ok ? (res.json() as Promise<ActivityDetailData>) : undefined;
      })
      .then((detail) => {
        if (!cancelled) selectedActivityDetail = detail;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const activityId = new URLSearchParams(
      options.search() || window.location.search,
    ).get("activity");
    if (activityId !== selectedActivityId) selectedActivityId = activityId;
  });

  function activityHref(id: string): string {
    const url = new URL(page.url.href);
    url.searchParams.set("activity", id);
    return `${url.pathname}${url.search}`;
  }

  return {
    activityHref,
    clear: () => {
      selectedActivityId = null;
    },
    get selectedActivity() {
      return selectedActivity;
    },
    get selectedActivityId() {
      return selectedActivityId;
    },
    get selectedActivityDetail() {
      return selectedActivityDetail;
    },
    get confirmedMissingActivityId() {
      return confirmedMissingActivityId;
    },
  };
}
