/** Subcommand and flag parsing for the Iroha CLI (replaces argparse). */

import { apiBaseFromEnvironment } from "./client.ts";

export class UsageError extends Error {}

interface Flag {
  /** Long flag without the leading dashes. */
  flag: string;
  kind: "string" | "int" | "enum" | "switch";
  choices?: string[];
  required?: boolean;
  repeat?: boolean;
}

interface CommandSpec {
  positional: string[];
  flags: Record<string, Flag>;
}

const FORMAT_JSON: Flag = { flag: "format", kind: "enum", choices: ["json"] };
const FORMAT_TABLE: Flag = { flag: "format", kind: "enum", choices: ["json", "table"] };
const LIMIT: Flag = { flag: "limit", kind: "int" };
const CURSOR: Flag = { flag: "cursor", kind: "string" };

function listing(extra: Record<string, Flag> = {}): CommandSpec {
  return { positional: [], flags: { ...extra, limit: LIMIT, cursor: CURSOR, format: FORMAT_JSON } };
}

function item(format: Flag = FORMAT_JSON): CommandSpec {
  return { positional: ["id"], flags: { format } };
}

/** resource/action -> flags and positionals. `"*"` is the resource's only action. */
export const COMMANDS: Record<string, CommandSpec> = {
  "import/file": {
    positional: ["path"],
    flags: {
      kind: { flag: "kind", kind: "enum", choices: ["apple_health_export", "gpx"], required: true },
      format: FORMAT_JSON,
    },
  },
  "activity/list": listing({
    from_date: { flag: "from", kind: "string" },
    to: { flag: "to", kind: "string" },
    sport: { flag: "sport", kind: "string" },
  }),
  "activity/get": item(),
  "sleep/list": listing({
    from_date: { flag: "from", kind: "string" },
    to: { flag: "to", kind: "string" },
  }),
  "sleep/get": item(),
  "daily/list": listing({
    from_date: { flag: "from", kind: "string" },
    to: { flag: "to", kind: "string" },
  }),
  "media/list": listing({
    family: { flag: "family", kind: "string" },
    media_type: { flag: "media-type", kind: "string" },
    completed_year: { flag: "completed-year", kind: "int" },
  }),
  "media/get": item(),
  "expense/create": {
    positional: [],
    flags: {
      input: { flag: "input", kind: "string", required: true },
      source_ref: { flag: "source-ref", kind: "string" },
      format: FORMAT_TABLE,
    },
  },
  "expense/list": {
    positional: [],
    flags: {
      from_date: { flag: "from", kind: "string" },
      to: { flag: "to", kind: "string" },
      currency: { flag: "currency", kind: "string" },
      category: { flag: "category", kind: "string" },
      limit: LIMIT,
      cursor: CURSOR,
      format: FORMAT_TABLE,
    },
  },
  "expense/get": { positional: ["expense_id"], flags: { format: FORMAT_TABLE } },
  "expense/update": {
    positional: ["expense_id"],
    flags: { input: { flag: "input", kind: "string", required: true }, format: FORMAT_TABLE },
  },
  "expense/delete": { positional: ["expense_id"], flags: { format: FORMAT_TABLE } },
  "report/monthly": {
    positional: [],
    flags: {
      month: { flag: "month", kind: "string", required: true },
      timezone: { flag: "timezone", kind: "string" },
      format: FORMAT_TABLE,
    },
  },
  "metric/list": { positional: [], flags: { format: FORMAT_TABLE } },
  "metric/get": { positional: ["metric_id"], flags: { format: FORMAT_TABLE } },
  "metric/series": {
    positional: ["metric_id"],
    flags: {
      from_date: { flag: "from", kind: "string", required: true },
      to: { flag: "to", kind: "string", required: true },
      grain: { flag: "grain", kind: "enum", choices: ["day", "month", "year"], required: true },
      timezone: { flag: "timezone", kind: "string" },
      dimension: { flag: "dimension", kind: "string", repeat: true },
      format: FORMAT_TABLE,
    },
  },
  "connection/list": { positional: [], flags: { format: FORMAT_TABLE } },
  "connection/action": {
    positional: ["path"],
    flags: { input: { flag: "input", kind: "string" }, format: FORMAT_JSON },
  },
  "media-write/decide": {
    positional: ["provider", "external_id", "target_item_id", "decision_kind"],
    flags: { "decision_kind": { flag: "decision-kind", kind: "switch" }, format: FORMAT_JSON },
  },
};

export interface Parsed {
  apiBase: string;
  resource: string;
  action: string;
  values: Record<string, string | number | string[]>;
  positional: Record<string, string>;
}

export const USAGE = `usage: bun scripts/iroha_cli.ts [--api-base URL] <resource> <action> [flags]

resources: import, activity, sleep, daily, media, expense, report, metric, connection, media-write`;

export function parse(argv: string[]): Parsed {
  let apiBase: string | undefined;
  const rest: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "-h" || arg === "--help") {
      throw new HelpRequested();
    }
    if (arg === "--api-base") {
      apiBase = argv[index + 1];
      if (apiBase === undefined) {
        throw new UsageError("--api-base requires a value");
      }
      index += 1;
    } else if (arg.startsWith("--api-base=")) {
      apiBase = arg.slice("--api-base=".length);
    } else {
      rest.push(arg);
    }
  }

  const [resource, action, ...tail] = rest;
  if (!resource || !action) {
    throw new UsageError("a resource and an action are required");
  }
  const spec = COMMANDS[`${resource}/${action}`];
  if (!spec) {
    throw new UsageError(`unsupported resource or action: ${resource} ${action}`);
  }

  const byFlag = new Map<string, [string, Flag]>();
  for (const [dest, flag] of Object.entries(spec.flags)) {
    byFlag.set(flag.flag, [dest, flag]);
  }

  const values: Record<string, string | number | string[]> = {};
  const positionals: string[] = [];
  for (let index = 0; index < tail.length; index += 1) {
    const arg = tail[index];
    if (!arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }
    const [name, inline] = arg.slice(2).split(/=(.*)/s, 2);
    const entry = byFlag.get(name);
    if (!entry) {
      throw new UsageError(`unrecognized argument: --${name}`);
    }
    const [dest, flag] = entry;
    let raw = inline;
    if (raw === undefined) {
      if (flag.kind === "switch") {
        values[dest] = "true";
        continue;
      }
      raw = tail[index + 1];
      index += 1;
    }
    if (raw === undefined) {
      throw new UsageError(`--${name} requires a value`);
    }
    if (flag.kind === "int") {
      const parsed = Number.parseInt(raw, 10);
      if (!Number.isInteger(parsed)) {
        throw new UsageError(`--${name} requires an integer`);
      }
      values[dest] = parsed;
    } else if (flag.kind === "enum") {
      if (!flag.choices?.includes(raw)) {
        throw new UsageError(`--${name} must be one of ${(flag.choices ?? []).join(", ")}`);
      }
      values[dest] = raw;
    } else if (flag.repeat) {
      const existing = values[dest];
      values[dest] = Array.isArray(existing) ? [...existing, raw] : [raw];
    } else {
      values[dest] = raw;
    }
  }

  for (const [dest, flag] of Object.entries(spec.flags)) {
    if (flag.required && values[dest] === undefined) {
      throw new UsageError(`--${flag.flag} is required`);
    }
    if (dest === "format" && values[dest] === undefined) {
      values[dest] = flag.choices?.[0] ?? "json";
    }
    if (dest === "decision_kind" && spec.positional.includes("decision_kind")) {
      continue;
    }
  }

  if (positionals.length > spec.positional.length) {
    throw new UsageError(`unexpected argument: ${positionals[spec.positional.length]}`);
  }
  for (const [index, name] of spec.positional.entries()) {
    const value = positionals[index];
    if (value === undefined) {
      throw new UsageError(`missing argument: ${name}`);
    }
    positionals[index] = value;
  }
  // media-write's decision_kind is positional with a fixed vocabulary.
  if (spec.positional.includes("decision_kind")) {
    const kind = positionals[spec.positional.indexOf("decision_kind")];
    if (!["attach", "keep_separate", "undo"].includes(kind)) {
      throw new UsageError("decision_kind must be one of attach, keep_separate, undo");
    }
    values.decision_kind = kind;
  }

  const named: Record<string, string> = {};
  for (const [index, name] of spec.positional.entries()) {
    named[name] = positionals[index];
  }
  return {
    apiBase: apiBase ?? apiBaseFromEnvironment(),
    resource,
    action,
    values,
    positional: named,
  };
}

export class HelpRequested extends Error {}
