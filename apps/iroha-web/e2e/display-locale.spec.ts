import { expect, test, type Page } from "@playwright/test";
import { useDesignLanguage } from "./design-language";
import { installExpensesFixtures } from "./expenses-fixtures";
import { installPilotFixtures } from "./pilot-fixtures";
import { installReportsFixtures } from "./reports-fixtures";

// The interface is English whatever the browser's language is.
test.use({ locale: "zh-CN" });

// Chinese dates and compact numbers, and the prefixes zh-CN puts on yen and
// dollars. textContent also covers the collapsed chart data tables.
async function expectEnglish(page: Page) {
  expect(await page.evaluate(() => navigator.language)).toBe("zh-CN");
  await expect(page.locator("body")).not.toContainText(/[年月日万]|JP¥|US\$/);
}

for (const language of ["almanac", "grapher"] as const) {
  test.describe(language, () => {
    test.beforeEach(({ page }) => useDesignLanguage(page, language));

    test("Overview names its months in English", async ({ page }) => {
      await installPilotFixtures(page, "overview");
      await page.goto("/overview");
      await expect(page.locator("body")).toContainText(/August 2026/);
      await expectEnglish(page);
    });

    test("Expenses shows yen as ¥", async ({ page }) => {
      await installExpensesFixtures(page);
      await page.goto("/expenses?date=2026-08");
      await expect(page.locator("body")).toContainText("¥12,345");
      await expectEnglish(page);
    });

    test("Reports shows yen as ¥", async ({ page }) => {
      await installReportsFixtures(page, { rich: true });
      await page.goto("/reports?date=2026-08");
      await expect(page.locator("body")).toContainText(/¥\d/);
      await expectEnglish(page);
    });
  });
}
