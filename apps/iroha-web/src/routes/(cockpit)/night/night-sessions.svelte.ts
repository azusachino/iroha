import type { Page, SleepSession } from "$lib/api";
import { listSleep } from "$lib/api";
import { createAsyncResource } from "$lib/asyncResource.svelte";

// The night list: one keyset page plus the append path the list's sentinel
// drives. Kept apart from the aggregate buckets so the "walk forward through
// history" concern lives in one place.
export interface NightSessionsOptions {
  pageSize: number;
  scope: () => { date?: string };
}

export function createNightSessions({ pageSize, scope }: NightSessionsOptions) {
  const sessionsResource = createAsyncResource<{
    date?: string;
    value: Page<SleepSession>;
  }>();
  const pageResource = createAsyncResource<Page<SleepSession>>();
  let pendingPage = $state<typeof sessionsResource.data>(null);
  let selected = $state<SleepSession | null>(null);

  const sessions = $derived(sessionsResource.data?.value.items ?? []);
  const loadMoreError = $derived(
    pendingPage === sessionsResource.data ? pageResource.error : null,
  );
  const loadingMore = $derived(
    pageResource.loading &&
      pendingPage != null &&
      pendingPage === sessionsResource.data &&
      pendingPage.date === scope().date,
  );
  const hasMore = $derived(
    (sessionsResource.data?.value.has_more ?? false) &&
      !sessionsResource.loading &&
      sessionsResource.data?.date === scope().date,
  );

  async function loadSessions(append = false, forceRefresh = false) {
    const currentScope = scope();
    if (append) {
      const previous = sessionsResource.data;
      if (!hasMore || !previous?.value.next_cursor || loadingMore) return;
      pendingPage = previous;
      const next = await pageResource.run(() =>
        listSleep(
          {
            limit: pageSize,
            cursor: previous.value.next_cursor!,
            ...currentScope,
          },
          { forceRefresh },
        ),
      );
      if (
        !next ||
        sessionsResource.data !== previous ||
        scope().date !== currentScope.date ||
        sessionsResource.loading
      )
        return;
      sessionsResource.mutate(() => ({
        date: currentScope.date,
        value: { ...next, items: [...previous.value.items, ...next.items] },
      }));
      pendingPage = sessionsResource.data;
      return;
    }
    pageResource.invalidate();
    pendingPage = null;
    const result = await sessionsResource.run(async () => ({
      date: currentScope.date,
      value: await listSleep(
        { limit: pageSize, ...currentScope },
        { forceRefresh },
      ),
    }));
    if (result) selected = result.value.items[0] ?? null;
  }

  function selectSession(session: SleepSession) {
    selected = session;
  }

  return {
    sessionsResource,
    pageResource,
    loadSessions,
    selectSession,
    get sessions() {
      return sessions;
    },
    get selected() {
      return selected;
    },
    get loadingMore() {
      return loadingMore;
    },
    get loadMoreError() {
      return loadMoreError;
    },
    get hasMore() {
      return hasMore;
    },
  };
}
