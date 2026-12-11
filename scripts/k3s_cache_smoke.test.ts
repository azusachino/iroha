import { describe, expect, test } from "bun:test";

import { CACHE_HEADER, type Getter, main, reportUrl, verifyCache } from "./k3s_cache_smoke.ts";

function response(cacheState: string, body = '{"schema":"monthly-report.v1"}'): Response {
  return new Response(body, { status: 200, headers: { [CACHE_HEADER]: cacheState } });
}

function fakeGetter(responses: Response[]): Getter & { calls: string[] } {
  const calls: string[] = [];
  const get = (async (url: string) => {
    calls.push(url);
    const next = responses.shift();
    if (!next) {
      throw new Error("unexpected request");
    }
    return next;
  }) as Getter & { calls: string[] };
  get.calls = calls;
  return get;
}

describe("k3s_cache_smoke", () => {
  test("report url uses canonical query encoding", () => {
    expect(reportUrl("https://iroha.test/", "2099-01", "Asia/Tokyo")).toBe(
      "https://iroha.test/api/v1/reports/monthly?month=2099-01&timezone=Asia%2FTokyo",
    );
  });

  test("accepts a cold then warm read", async () => {
    const get = fakeGetter([response("MISS"), response("HIT")]);
    const result = await verifyCache(get, "https://iroha.test", "2099-01");
    expect([result.first, result.second]).toEqual(["MISS", "HIT"]);
    expect(get.calls).toHaveLength(2);
    expect(get.calls[0]).toBe(get.calls[1]);
  });

  test("accepts a pre-warmed probe", async () => {
    const get = fakeGetter([response("HIT"), response("HIT")]);
    expect((await verifyCache(get, "https://iroha.test", "2099-01")).first).toBe("HIT");
  });

  test("rejects a second miss", async () => {
    const get = fakeGetter([response("MISS"), response("MISS")]);
    await expect(verifyCache(get, "https://iroha.test", "2099-01")).rejects.toThrow(
      /second cache state/,
    );
  });

  test("rejects an unexpected schema", async () => {
    const get = fakeGetter([response("MISS", '{"schema":"other"}'), response("HIT")]);
    await expect(verifyCache(get, "https://iroha.test", "2099-01")).rejects.toThrow(/schema/);
  });
});

describe("k3s_cache_smoke.main", () => {
  test("usage errors exit 2 instead of silently ignoring the flag", async () => {
    const err: string[] = [];
    const original = console.error;
    console.error = (message: string) => err.push(String(message));
    let codes: number[] = [];
    try {
      codes = [await main(["--nope"]), await main(["--month"])];
    } finally {
      console.error = original;
    }
    expect(codes).toEqual([2, 2]);
    expect(err.join("\n")).toContain("unrecognized argument: --nope");
    expect(err.join("\n")).toContain("--month requires a value");
    expect(err.join("\n")).toContain("usage: bun scripts/k3s_cache_smoke.ts");
  });
});
