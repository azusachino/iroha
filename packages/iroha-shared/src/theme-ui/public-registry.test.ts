import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { DesignLanguage } from "../theme/themes";
import { getPublicShell } from "./public-registry";

describe("public-registry", () => {
  it("maps each known language to its own shell", () => {
    expect(getPublicShell("grapher")).toBeTypeOf("function");
    expect(getPublicShell("almanac")).not.toBe(getPublicShell("grapher"));
  });

  it("imports only the two public shells, never the cockpit registry", () => {
    // The tier-2 invariant: the public path resolves its shell through this
    // file, so this file must not pull any cockpit composition the way
    // registry.ts does.
    const source = readFileSync(
      fileURLToPath(new URL("./public-registry.ts", import.meta.url)),
      "utf8",
    );
    const imports = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map(
      (match) => match[1],
    );
    expect(imports).toEqual(
      expect.arrayContaining([
        "./grapher/PublicShell.svelte",
        "./almanac/PublicShell.svelte",
      ]),
    );
    for (const specifier of imports) {
      expect(specifier, "public-registry imports").not.toMatch(
        /registry|Today|Sleep|Expenses|Reports|Daily|Activities|Dashboard|Media\/|ActivityDetail|grapher\/Shell/,
      );
    }
  });

  it("covers every design language, so a caller never falls off the map", () => {
    const languages: DesignLanguage[] = ["grapher", "almanac"];
    for (const language of languages) {
      expect(getPublicShell(language)).toBeTruthy();
    }
  });
});
