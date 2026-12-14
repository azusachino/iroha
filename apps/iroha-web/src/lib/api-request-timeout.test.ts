import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  REQUEST_TIMEOUT_CODE,
  REQUEST_TIMEOUT_MS,
  getJSON,
  requestJSON,
} from "./api/http";

// A request that never settles must not hang its caller forever (iroha#285:
// Today's Refresh spun while `loading` stayed true). `requestJSON` gives every
// request a default timeout, and a caller that brings its own signal keeps it.
function neverAnswers() {
  return ((_input: unknown, init?: RequestInit) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () =>
        reject(new DOMException("aborted", "AbortError")),
      );
    })) as unknown as typeof fetch;
}

// The headers arriving is not the request finishing: the same budget has to
// cover the body read, or a response whose body stream stalls hangs the caller
// exactly like an unanswered request (iroha#285).
function bodyNeverCompletes() {
  return (async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("{"));
        },
      }),
      { headers: { "content-type": "application/json" } },
    )) as unknown as typeof fetch;
}

describe("requestJSON default timeout", () => {
  afterEach(() => vi.useRealTimers());

  it("stops waiting and reports a retryable timeout", async () => {
    vi.useFakeTimers();
    const pending = getJSON("/api/v1/briefing?date=2026-12-14", {
      fetchFn: neverAnswers(),
    }).catch((cause: unknown) => cause);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    const cause = await pending;

    expect(cause).toBeInstanceOf(ApiError);
    const error = cause as ApiError;
    expect(error.code).toBe(REQUEST_TIMEOUT_CODE);
    expect(error.status).toBe(0);
    expect(error.message).toContain("timed out");
  });

  it("hands fetch a signal while the request is in flight", async () => {
    const seen: (AbortSignal | null | undefined)[] = [];
    const fakeFetch = (async (_input: unknown, init?: RequestInit) => {
      seen.push(init?.signal);
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    }) as unknown as typeof fetch;

    await requestJSON("/api/v1/own", {}, fakeFetch);

    expect(seen).toHaveLength(1);
    expect(seen[0]?.aborted).toBe(false);
  });

  it("drops its timer once a response arrives", async () => {
    vi.useFakeTimers();
    const fakeFetch = (async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    })) as unknown as typeof fetch;

    await requestJSON("/api/v1/own", {}, fakeFetch);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps the budget armed while the body is read", async () => {
    vi.useFakeTimers();
    const pending = requestJSON(
      "/api/v1/briefing",
      {},
      bodyNeverCompletes(),
    ).catch((cause: unknown) => cause);
    // Let the headers arrive and the body read start before the budget ends.
    await vi.advanceTimersByTimeAsync(1);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    const cause = await pending;

    expect(cause).toBeInstanceOf(ApiError);
    const error = cause as ApiError;
    expect(error.code).toBe(REQUEST_TIMEOUT_CODE);
    expect(error.status).toBe(0);
    expect(error.message).toContain("timed out");
  });

  it("still aborts when the caller aborts, and says so", async () => {
    const controller = new AbortController();
    const pending = requestJSON(
      "/api/v1/briefing?date=2026-12-14",
      { signal: controller.signal },
      neverAnswers(),
    ).catch((cause: unknown) => cause);

    controller.abort();
    const cause = await pending;

    expect(cause).not.toBeInstanceOf(ApiError);
    expect((cause as DOMException).name).toBe("AbortError");
  });
});
