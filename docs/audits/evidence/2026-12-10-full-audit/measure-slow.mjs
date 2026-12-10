// Slow-4G + 4x CPU profile of the live public archive (read-only GETs).
// Evidence for the performance section: the archive is a client-rendered SPA,
// so nothing above the fold exists until the JS bundle has booted.
// Run: node docs/audits/evidence/2026-12-10-full-audit/measure-slow.mjs
import { chromium } from "/home/haru/Projects/project-github/harus-workstation/vendor/iroha/node_modules/.bun/@playwright+test@1.65.1/node_modules/playwright/index.mjs";
import { writeFileSync } from "node:fs";

const base = "http://127.0.0.1:18080/";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.addInitScript(() => {
  window.__cwv = { lcp: null, cls: 0 };
  new PerformanceObserver((l) => {
    for (const e of l)
      window.__cwv.lcp = { ms: Math.round(e.startTime), element: e.element?.tagName ?? null };
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => {
    for (const e of l) if (!e.hadRecentInput) window.__cwv.cls += e.value;
  }).observe({ type: "layout-shift", buffered: true });
});
const cdp = await page.context().newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
await cdp.send("Network.enable");
await cdp.send("Network.emulateNetworkConditions", {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
});

await page.goto(base, { waitUntil: "load" });
const readyMs = await page.evaluate(
  () =>
    new Promise((resolve) => {
      const start = performance.now();
      const tick = () => {
        const rows =
          document.querySelectorAll('[role="tabpanel"] tbody tr').length +
          document.querySelectorAll('[role="tabpanel"] li.media-row').length;
        if (rows > 0) resolve(Math.round(performance.now() - start));
        else if (performance.now() - start > 30000) resolve(null);
        else requestAnimationFrame(tick);
      };
      tick();
    }),
);
await page.waitForTimeout(500);
const result = await page.evaluate(() => ({
  fcp: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? -1),
  dom_content_loaded: Math.round(performance.getEntriesByType("navigation")[0].domContentLoadedEventEnd),
  load: Math.round(performance.getEntriesByType("navigation")[0].loadEventEnd),
  lcp: window.__cwv.lcp,
  hero_title_present: !!document.querySelector("header h1")?.textContent?.trim(),
  cls: Number(window.__cwv.cls.toFixed(4)),
}));
const out = {
  profile: { network: "Slow 4G (1.6 Mbps, 150ms RTT)", cpu: "4x throttle", viewport: "390x844" },
  measured_at: new Date().toISOString(),
  ms_until_first_activity_row: readyMs,
  ...result,
};
writeFileSync(new URL("./metrics-slow.json", import.meta.url), `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out, null, 2));
await browser.close();
