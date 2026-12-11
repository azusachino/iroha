import { describe, expect, it } from "vitest";

const routePages = import.meta.glob("./**/+page.svelte", { eager: true });
const routeLoads = import.meta.glob("./**/+page.ts", { eager: true });
const routeLayouts = import.meta.glob("./**/+layout.svelte", { eager: true });

describe("public route group", () => {
  it("owns the archive's URLs and its own shell", () => {
    expect(routePages["./(public)/+page.svelte"]).toBeDefined();
    expect(routePages["./(public)/showcase/+page.svelte"]).toBeDefined();
    expect(routeLayouts["./(public)/+layout.svelte"]).toBeDefined();
  });

  it("leaves no page at the root outside the groups", () => {
    expect(routePages["./+page.svelte"]).toBeUndefined();
    expect(routeLoads["./+page.ts"]).toBeUndefined();
  });
});

describe("cockpit route group", () => {
  it("has its own shell", () => {
    expect(routeLayouts["./(cockpit)/+layout.svelte"]).toBeDefined();
  });

  it("serves the day-aggregator cockpit at /today (no redirect)", () => {
    expect(routePages["./(cockpit)/today/+page.svelte"]).toBeDefined();
    expect(routeLoads["./(cockpit)/today/+page.ts"]).toBeUndefined();
  });

  it("has concrete page files for the user-facing primary URLs", () => {
    expect(routePages["./(cockpit)/patterns/+page.svelte"]).toBeDefined();
    expect(routePages["./(cockpit)/motion/+page.svelte"]).toBeDefined();
    expect(routePages["./(cockpit)/library/+page.svelte"]).toBeDefined();
    expect(routePages["./(cockpit)/library/[id]/+page.svelte"]).toBeDefined();
    expect(routePages["./(cockpit)/overview/+page.svelte"]).toBeDefined();
    expect(routePages["./(cockpit)/night/+page.svelte"]).toBeDefined();
    expect(routePages["./(cockpit)/night/[id]/+page.svelte"]).toBeDefined();
    expect(routePages["./(cockpit)/to-go/+page.svelte"]).toBeDefined();
    expect(routePages["./(cockpit)/admin/+page.svelte"]).toBeDefined();
    expect(routePages["./(cockpit)/manual/+page.svelte"]).toBeDefined();
    expect(routePages["./(cockpit)/expenses/+page.svelte"]).toBeDefined();
    expect(routePages["./(cockpit)/reports/+page.svelte"]).toBeDefined();
  });

  it("keeps the old page URLs as redirects", () => {
    expect(routeLoads["./(cockpit)/dashboard/+page.ts"]).toBeDefined();
    expect(routeLoads["./(cockpit)/daily/+page.ts"]).toBeDefined();
    expect(routeLoads["./(cockpit)/activities/+page.ts"]).toBeDefined();
    expect(routeLoads["./(cockpit)/activities/[id]/+page.ts"]).toBeDefined();
    expect(routeLoads["./(cockpit)/sleep/+page.ts"]).toBeDefined();
    expect(routeLoads["./(cockpit)/sleep/[id]/+page.ts"]).toBeDefined();
    expect(routeLoads["./(cockpit)/media/+page.ts"]).toBeDefined();
    expect(routeLoads["./(cockpit)/media/[id]/+page.ts"]).toBeDefined();
  });

  it("keeps navigation grouped instead of growing the top tab row", async () => {
    const { navigationGroups } = await import("$lib/navigation");
    expect(navigationGroups.map((group) => group.label)).toEqual([
      "Primary",
      "Domains",
      "Analyze",
      "More",
    ]);
    expect(navigationGroups[0].items.map((item) => item.href)).toEqual([
      "/today",
      "/overview",
    ]);
    expect(
      navigationGroups
        .slice(1)
        .flatMap((group) => group.items)
        .map((item) => item.href),
    ).toEqual([
      "/motion",
      "/night",
      "/library",
      "/expenses",
      "/patterns",
      "/reports",
      "/to-go",
      "/admin",
      "/manual",
      "/showcase",
    ]);
  });

  it("does not keep the old /u page route", () => {
    expect(routePages["./u/+page.svelte"]).toBeUndefined();
  });
});
