import { afterEach, describe, expect, it, vi } from "vitest";
import { auth, loadSession } from "./auth.svelte";

const session = {
  setup_required: false,
  authenticated: true,
  username: "synthetic-owner",
};

// getAuthSession reaches the global fetch; a deferred response lets the test
// hold the answer open while a second caller arrives.
function holdSessionAnswer() {
  let calls = 0;
  let answer!: (value: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    answer = resolve;
  });
  const fetchFn = vi.fn(() => {
    calls += 1;
    return pending;
  }) as unknown as typeof fetch;
  const release = (body: unknown = session) =>
    answer(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  vi.stubGlobal("fetch", fetchFn);
  return {
    calls: () => calls,
    release,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("loadSession shares one in-flight session read", () => {
  it("two concurrent callers pay for one fetch", async () => {
    const sessionFetch = holdSessionAnswer();

    const first = loadSession();
    const second = loadSession();
    expect(sessionFetch.calls()).toBe(1);

    sessionFetch.release();
    await Promise.all([first, second]);
    expect(auth.status).toBe("ready");
    expect(sessionFetch.calls()).toBe(1);
  });

  it("a caller after the shared read settled starts a fresh read", async () => {
    const sessionFetch = holdSessionAnswer();

    const first = loadSession();
    sessionFetch.release();
    await first;

    const second = loadSession();
    expect(sessionFetch.calls()).toBe(2);
    sessionFetch.release();
    await second;
  });
});
