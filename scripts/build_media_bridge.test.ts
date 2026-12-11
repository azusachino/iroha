import { describe, expect, test } from "bun:test";

import {
  BGM_MAP_URL,
  FRIBB_URL,
  HOP_BANGUMI_TO_MAL,
  HOP_MAL_TO_ANILIST,
  type Queryable,
  buildBangumiToMal,
  buildMalToAnilist,
  main,
  upsertHop,
} from "./build_media_bridge.ts";

function fakeConnection(): Queryable & { calls: Array<{ query: string; values: unknown[] }> } {
  const calls: Array<{ query: string; values: unknown[] }> = [];
  const conn = {
    calls,
    unsafe: async (query: string, values: unknown[]) => {
      calls.push({ query, values });
      return [];
    },
  };
  return conn;
}

describe("build_media_bridge builders", () => {
  test("bangumi->mal skips unmatched entries", () => {
    const records = [
      { bgm_id: "8", mal_id: "2904" },
      { bgm_id: "12", mal_id: "" },
      { bgm_id: "50" },
    ];
    expect([...buildBangumiToMal(records)]).toEqual([["8", "2904"]]);
  });

  test("bangumi->mal values are strings", () => {
    const result = buildBangumiToMal([{ bgm_id: 8, mal_id: 2904 }]);
    expect(result.get("8")).toBe("2904");
    expect(typeof result.get("8")).toBe("string");
  });

  test("mal->anilist skips unmatched entries", () => {
    const records = [{ mal_id: 290, anilist_id: 290 }, { mal_id: 300 }, { anilist_id: 1225 }];
    expect([...buildMalToAnilist(records)]).toEqual([["290", "290"]]);
  });
});

describe("build_media_bridge.upsertHop", () => {
  test("sends one row per mapping with the upsert tail", async () => {
    const conn = fakeConnection();
    await upsertHop(conn, HOP_BANGUMI_TO_MAL, new Map([["8", "2904"], ["12", "300"]]));
    expect(conn.calls).toHaveLength(1);
    const { query, values } = conn.calls[0];
    expect(query).toContain("on conflict (hop, source_id) do update");
    expect(query).toContain("set target_id = excluded.target_id");
    expect(values).toEqual([HOP_BANGUMI_TO_MAL, "8", "2904", "12", "300"]);
  });

  test("skips an empty mapping", async () => {
    const conn = fakeConnection();
    await upsertHop(conn, HOP_MAL_TO_ANILIST, new Map());
    expect(conn.calls).toEqual([]);
  });
});

describe("build_media_bridge.main", () => {
  test("requires a database url", async () => {
    expect(await main([], {}, async () => [], () => fakeConnection())).toBe(2);
  });

  test("upserts both hops from the community sources", async () => {
    const conn = fakeConnection();
    const fetched: string[] = [];
    const code = await main(
      [],
      { DATABASE_URL: "postgres://example" },
      async (url: string) => {
        fetched.push(url);
        return url === BGM_MAP_URL
          ? [{ bgm_id: 8, mal_id: 2904 }]
          : [{ mal_id: 2904, anilist_id: 100 }];
      },
      () => conn,
    );
    expect(code).toBe(0);
    expect(fetched).toEqual([BGM_MAP_URL, FRIBB_URL]);
    expect(conn.calls.map((call) => call.values[0])).toEqual([
      HOP_BANGUMI_TO_MAL,
      HOP_MAL_TO_ANILIST,
    ]);
  });
});
