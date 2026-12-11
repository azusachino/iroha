import { describe, expect, test } from "bun:test";

import { type Getter, main, soak } from "./local_stack_soak.ts";

function fakeGetter(statuses: number[]): Getter & { calls: string[] } {
  const calls: string[] = [];
  const get = (async (url: string) => {
    calls.push(url);
    const status = statuses.shift() ?? 200;
    return new Response("{}", { status });
  }) as Getter & { calls: string[] };
  get.calls = calls;
  return get;
}

describe("local_stack_soak.soak", () => {
  test("probes health and activities for the whole window", async () => {
    const get = fakeGetter([200, 200, 200, 200]);
    let clock = 0;
    const code = await soak(get, "http://stack.test", 2, 1, () => clock, async (ms) => {
      clock += ms;
    });
    expect(code).toBe(0);
    expect(get.calls).toEqual([
      "http://stack.test/healthz",
      "http://stack.test/api/v1/activities?limit=1",
      "http://stack.test/healthz",
      "http://stack.test/api/v1/activities?limit=1",
    ]);
  });

  test("fails on the first non-200 probe", async () => {
    const get = fakeGetter([200, 503]);
    let clock = 0;
    const code = await soak(get, "http://stack.test", 4, 1, () => clock, async (ms) => {
      clock += ms;
    });
    expect(code).toBe(1);
    expect(get.calls).toHaveLength(2);
  });
});

describe("local_stack_soak.main", () => {
  test("usage errors exit 2 before any request", async () => {
    const err: string[] = [];
    const original = console.error;
    console.error = (message: string) => err.push(String(message));
    let codes: number[] = [];
    try {
      codes = [await main(["--nope"]), await main(["--duration-s"])];
    } finally {
      console.error = original;
    }
    expect(codes).toEqual([2, 2]);
    expect(err.join("\n")).toContain("unknown argument: --nope");
    expect(err.join("\n")).toContain("--duration-s requires a value");
    expect(err.join("\n")).toContain("usage: bun scripts/local_stack_soak.ts");
  });
});
