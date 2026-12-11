import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { APP_COMPOSE_FILE, ROOT } from "./dev_stack.ts";
import { changedServices, snapshot } from "./dev_watch.ts";

describe("dev_watch.changedServices", () => {
  test("Go changes rebuild server and job", () => {
    const file = path.join(ROOT, "apps", "iroha-server", "main.go");
    expect(changedServices(new Map([[file, 1]]), new Map([[file, 2]]))).toEqual(["job", "server"]);
  });

  test("web changes rebuild web only", () => {
    const file = path.join(ROOT, "apps", "iroha-web", "src", "app.css");
    expect(changedServices(new Map([[file, 1]]), new Map([[file, 2]]))).toEqual(["web"]);
  });

  test("workspace and shared changes rebuild web only", () => {
    for (const relative of ["bun.lock", "package.json", "packages/iroha-shared/src/Theme.svelte"]) {
      const file = path.join(ROOT, relative);
      expect(changedServices(new Map([[file, 1]]), new Map([[file, 2]]))).toEqual(["web"]);
      expect(changedServices(new Map([[file, 1]]), new Map())).toEqual(["web"]);
    }
  });

  test("compose changes rebuild every service", () => {
    expect(changedServices(new Map([[APP_COMPOSE_FILE, 1]]), new Map([[APP_COMPOSE_FILE, 2]]))).toEqual([
      "job",
      "server",
      "web",
    ]);
  });
});

describe("dev_watch.snapshot", () => {
  test("includes workspace sources and ignores generated files", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dev-watch-"));
    const source = path.join(root, "shared/src/Theme.svelte");
    const generated = path.join(root, "shared/.svelte-kit/generated.ts");
    const dependency = path.join(root, "shared/node_modules/library/index.ts");
    const lock = path.join(root, "bun.lock");
    for (const file of [source, generated, dependency, lock]) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, "fixture");
    }

    const result = snapshot({
      goRoots: [],
      webRoots: [path.join(root, "shared")],
      workspaceFiles: [lock],
      composeFiles: [],
    });
    expect(result.has(source)).toBe(true);
    expect(result.has(lock)).toBe(true);
    expect(result.has(generated)).toBe(false);
    expect(result.has(dependency)).toBe(false);
  });
});
