#!/usr/bin/env bun
/**
 * Refresh the two-hop Bangumi->MAL->AniList media bridge in Postgres.
 *
 * Upserts tb_media_ref_bridge (migration 00012), which
 * apps/iroha-imports/media_resolution.go's LoadTwoHopMediaRefBridgeFromDB loads
 * into an in-memory map at iroha-job startup, same shape as before this moved
 * out of ConfigMap-mounted JSON files.
 *
 * Sources (community-maintained, not iroha's own data):
 *   Bangumi subject id -> MAL id : Rhilip/BangumiExtLinker  data/anime_map.json
 *   MAL id -> AniList id         : Fribb/anime-lists         anime-list-mini.json
 *
 * Usage: bun scripts/build_media_bridge.ts
 */

import { SQL } from "bun";

const UA = "iroha/0.1 (+https://github.com/azusachino/iroha)";
export const BGM_MAP_URL = "https://rhilip.github.io/BangumiExtLinker/data/anime_map.json";
export const FRIBB_URL = "https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-mini.json";

export const HOP_BANGUMI_TO_MAL = "bangumi_to_mal";
export const HOP_MAL_TO_ANILIST = "mal_to_anilist";

const UPSERT_TAIL = `on conflict (hop, source_id) do update
      set target_id = excluded.target_id, updated_at = excluded.updated_at`;

export interface Queryable {
  unsafe: (query: string, values: unknown[]) => Promise<unknown>;
}

export async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    throw new Error(`${url} returned HTTP ${response.status}`);
  }
  return response.json();
}

/** bgm_id -> mal_id, skipping entries with no MAL match. */
export function buildBangumiToMal(records: Array<Record<string, unknown>>): Map<string, string> {
  const out = new Map<string, string>();
  for (const record of records) {
    if (record.bgm_id && record.mal_id) {
      out.set(String(record.bgm_id), String(record.mal_id));
    }
  }
  return out;
}

/** mal_id -> anilist_id, skipping entries with no AniList match. */
export function buildMalToAnilist(records: Array<Record<string, unknown>>): Map<string, string> {
  const out = new Map<string, string>();
  for (const record of records) {
    if (record.mal_id && record.anilist_id) {
      out.set(String(record.mal_id), String(record.anilist_id));
    }
  }
  return out;
}

export function upsertSql(hop: string, mapping: Map<string, string>): { query: string; values: unknown[] } {
  const values: unknown[] = [hop];
  const rows = [...mapping].map(([sourceId, targetId], index) => {
    values.push(sourceId, targetId);
    const base = index * 2;
    return `($1, $${base + 2}, $${base + 3}, now())`;
  });
  const query = `insert into tb_media_ref_bridge (hop, source_id, target_id, updated_at)
    values ${rows.join(", ")}
    ${UPSERT_TAIL}`;
  return { query, values };
}

export async function upsertHop(conn: Queryable, hop: string, mapping: Map<string, string>): Promise<void> {
  if (mapping.size === 0) {
    return;
  }
  const { query, values } = upsertSql(hop, mapping);
  await conn.unsafe(query, values);
}

export async function main(
  argv: string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
  fetcher: (url: string) => Promise<unknown> = fetchJson,
  connect: (url: string) => Queryable = (url) => new SQL(url),
): Promise<number> {
  if (argv.length > 0) {
    console.error("usage: bun scripts/build_media_bridge.ts");
    return 2;
  }
  const databaseUrl = env.DATABASE_URL || env.IROHA_DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL or IROHA_DATABASE_URL is required");
    return 2;
  }

  console.log(`fetching ${BGM_MAP_URL}`);
  const bgmToMal = buildBangumiToMal((await fetcher(BGM_MAP_URL)) as Array<Record<string, unknown>>);
  console.log(`fetching ${FRIBB_URL}`);
  const malToAnilist = buildMalToAnilist((await fetcher(FRIBB_URL)) as Array<Record<string, unknown>>);

  const conn = connect(databaseUrl);
  await upsertHop(conn, HOP_BANGUMI_TO_MAL, bgmToMal);
  await upsertHop(conn, HOP_MAL_TO_ANILIST, malToAnilist);

  console.log(`upserted ${bgmToMal.size} bangumi->mal rows`);
  console.log(`upserted ${malToAnilist.size} mal->anilist rows`);
  return 0;
}

if (import.meta.main) {
  process.exit(await main());
}
