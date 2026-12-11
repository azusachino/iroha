#!/usr/bin/env bun
/** Run non-mutating HTTP checks against the complete local stack. */

import { type Getter, login, ownerGetter } from "./iroha_auth.ts";

export const USAGE = `usage: bun scripts/local_stack_soak.ts [--api-base URL] [--duration-s N]
       [--interval-s N] [--allow-owner-setup]`;

interface Options {
  apiBase: string;
  durationS: number;
  intervalS: number;
  allowOwnerSetup: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    apiBase: "http://127.0.0.1:8080",
    durationS: 60,
    intervalS: 2,
    allowOwnerSetup: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const value = argv[index + 1];
    const take = (): string => {
      index += 1;
      if (value === undefined) {
        throw new Error(`${arg} requires a value`);
      }
      return value;
    };
    if (arg === "--api-base") {
      options.apiBase = take();
    } else if (arg === "--duration-s") {
      options.durationS = Number.parseInt(take(), 10);
    } else if (arg === "--interval-s") {
      options.intervalS = Number.parseFloat(take());
    } else if (arg === "--allow-owner-setup") {
      options.allowOwnerSetup = true;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return options;
}

async function probe(get: Getter, url: string): Promise<void> {
  const response = await get(url, 5_000);
  if (response.status !== 200) {
    throw new Error(`${url} returned HTTP ${response.status}`);
  }
}

export async function soak(
  get: Getter,
  apiBase: string,
  durationS: number,
  intervalS: number,
  now: () => number = () => Date.now(),
  sleep: (ms: number) => Promise<void> = (ms) => Bun.sleep(ms),
): Promise<number> {
  const urls = [`${apiBase}/healthz`, `${apiBase}/api/v1/activities?limit=1`];
  const deadline = now() + durationS * 1000;
  let probes = 0;
  while (now() < deadline) {
    try {
      for (const url of urls) {
        await probe(get, url);
        probes += 1;
      }
    } catch (error) {
      console.log(`soak failed after ${probes} probes: ${(error as Error).message}`);
      return 1;
    }
    await sleep(intervalS * 1000);
  }
  console.log(`soak passed: ${probes} HTTP probes in ${durationS}s`);
  return 0;
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  let options: Options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(`soak failed: ${(error as Error).message}`);
    console.error(USAGE);
    return 2;
  }
  try {
    const session = await login(options.apiBase, { allowSetup: options.allowOwnerSetup });
    return await soak(ownerGetter(session), options.apiBase, options.durationS, options.intervalS);
  } catch (error) {
    console.error(`soak failed: ${(error as Error).message}`);
    return 1;
  }
}

if (import.meta.main) {
  process.exit(await main());
}
