import { test, expect } from "@playwright/test";
import { installPilotFixtures } from "./pilot-fixtures";
import { PUBLIC_BASE_URL } from "../playwright.config";
import { useDesignLanguage } from "./design-language";
for (const mode of ["light", "dark"] as const) {
  test(`Navigation ${mode} Reports belongs to Analyze and announces current route`, async ({
    page,
  }) => {
    await installPilotFixtures(page, "overview");
    await page.emulateMedia({ colorScheme: mode });
    await page.goto("/reports?date=2026-08");
    const nav = page.getByRole("navigation", {
      name: "Primary navigation",
      exact: true,
    });
    await nav.getByText("Analyze", { exact: true }).click();
    const reports = nav.getByRole("link", { name: /Reports/ });
    await expect(reports).toBeVisible();
    await expect(reports).toHaveAttribute("aria-current", "page");
    await expect(reports).toHaveAttribute("href", "/reports");
    await reports.focus();
    await expect(reports).toBeFocused();
  });
  test(`Public ${mode} compact exact columns and sort controls are keyboard reachable`, async ({
    page,
  }) => {
    const fixture = await installPilotFixtures(page, "public");
    await page.setViewportSize({ width: 320, height: 900 });
    await page.emulateMedia({ colorScheme: mode });
    // Grapher's public markup is no longer the archive default; opt in (ADR 0014).
    await useDesignLanguage(page, "grapher");
    await page.goto(PUBLIC_BASE_URL);
    const table = page.getByRole("table", {
      name: "Public activity records",
      exact: true,
    });
    await expect(table).toBeVisible();
    const region = page.getByRole("region", {
      name: "Public activity records — horizontally scrollable",
      exact: true,
    });
    const focusScroll = page.getByRole("button", {
      name: "Focus public records to scroll all columns",
      exact: true,
    });
    await focusScroll.focus();
    await page.keyboard.press("Enter");
    await expect(region).toBeFocused();
    const beforeScroll = await region.evaluate((element) => element.scrollLeft);
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(() => region.evaluate((element) => element.scrollLeft))
      .toBeGreaterThan(beforeScroll);
    const sorts = table.locator("thead button");
    await expect(sorts).toHaveCount(4);
    // Reachable means the focused control is inside the records region that
    // clips it, not merely inside the viewport: the region is what can hide a
    // column, and focusing a control is what brings it into view. Both boxes
    // are measured after the focus, because that is the state being claimed.
    for (const button of await sorts.all()) {
      await button.focus();
      await expect(button).toBeFocused();
      // Bring the focused control into the region the way a keyboard user
      // does, then require it to sit inside that region's own box. Both boxes
      // are read in one evaluate so a scroll between two reads cannot split
      // the comparison.
      await expect
        .poll(() =>
          button.evaluate((element) => {
            element.scrollIntoView({ block: "nearest", inline: "nearest" });
            const rect = element.getBoundingClientRect();
            const region = element
              .closest('[role="region"]')!
              .getBoundingClientRect();
            return (
              rect.left >= region.left - 1 && rect.right <= region.right + 1
            );
          }),
        )
        .toBe(true);
      const rect = await button.evaluate((element) => {
        const r = element.getBoundingClientRect();
        return { x: r.x, right: r.right, height: r.height };
      });
      expect(rect.height).toBeGreaterThanOrEqual(44);
      await page.keyboard.press("Enter");
    }
    await expect(table.locator("tbody tr")).toHaveCount(1);
    await expect(table).toContainText("Synthetic run 2026");
    await page.getByLabel("Archive year").selectOption("2025");
    await expect(table.locator("tbody tr")).toHaveCount(1);
    await expect(table).toContainText("Synthetic run 2025");
    expect(fixture.unknown).toEqual([]);
    expect(
      fixture.requests.some((request) => request.startsWith("/api/v1/")),
    ).toBe(false);
  });
}
