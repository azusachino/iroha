import { afterEach, describe, expect, it, vi } from "vitest";
import { createAsyncResource } from "./asyncResource.svelte";
import { getBriefing } from "./api";

// iroha#285: Today's Refresh button spins while `loading` and is disabled
// while it spins. requestJSON gives fetch no timeout or AbortSignal, so one
// request that never settles (stalled connection, server blocked on a
// recompute) leaves `loading` true forever; only a day change recovers.
describe("Today briefing refresh never settles (iroha#285)", () => {
  afterEach(() => vi.useRealTimers());

  it("clears loading within 2 minutes when the server never answers", async () => {
    vi.useFakeTimers();
    const neverAnswers = ((_input: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        // A real fetch rejects when its signal aborts; without a signal it
        // waits forever.
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      })) as unknown as typeof fetch;

    const resource = createAsyncResource<unknown>();
    void resource.run(() =>
      getBriefing("2026-12-14", { fetchFn: neverAnswers, forceRefresh: true }),
    );
    expect(resource.loading).toBe(true);

    await vi.advanceTimersByTimeAsync(120_000);

    expect(resource.loading).toBe(false);
    expect(resource.error).not.toBeNull();
  });
});
