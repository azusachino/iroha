// Measure the live public archive at http://127.0.0.1:18080/ read-only.
// Output: metrics.json beside this file. Run with:
//   node docs/audits/evidence/2026-12-10-full-audit/measure.mjs
import { chromium } from "/home/haru/Projects/project-github/harus-workstation/vendor/iroha/node_modules/.bun/@playwright+test@1.65.1/node_modules/playwright/index.mjs";
import { writeFileSync } from "node:fs";

const base = "http://127.0.0.1:18080/";
const browser = await chromium.launch();
const out = { base, measured_at: new Date().toISOString(), viewports: {} };

for (const [name, viewport] of [
  ["desk", { width: 1280, height: 900 }],
  ["phone", { width: 390, height: 844 }],
]) {
  const page = await browser.newPage({ viewport });
  await page.addInitScript(() => {
    window.__cwv = { lcp: null, cls: 0, longtasks: 0, longtask_ms: 0 };
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__cwv.lcp = { ms: Math.round(e.startTime), element: e.element?.tagName ?? null, size: e.size };
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cwv.cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) { window.__cwv.longtasks += 1; window.__cwv.longtask_ms += e.duration; }
    }).observe({ type: "longtask", buffered: true });
  });
  const requests = [];
  page.on("requestfinished", async (r) => {
    const res = await r.response();
    const sizes = await r.sizes().catch(() => null);
    requests.push({
      url: r.url().replace(base, "/"),
      status: res?.status() ?? null,
      encoded: sizes?.responseBodySize ?? null,
      ms: Math.round(r.timing().responseEnd),
    });
  });
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);

  const metrics = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const paints = Object.fromEntries(
      performance.getEntriesByType("paint").map((p) => [p.name, Math.round(p.startTime)]),
    );
    const lcp = performance.getEntriesByType("largest-contentful-paint").at(-1);
    const doc = document.documentElement;
    const wide = [...document.querySelectorAll("body *")]
      .filter((el) => el.getBoundingClientRect().width > window.innerWidth + 1)
      .slice(0, 5)
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 120));
    const sidebar = document.querySelector(".grapher-header");
    return {
      paints,
      dom_content_loaded: Math.round(nav.domContentLoadedEventEnd),
      load_event: Math.round(nav.loadEventEnd),
      lcp: window.__cwv?.lcp ?? (lcp ? { ms: Math.round(lcp.startTime), element: lcp.element?.tagName, size: lcp.size } : null),
      cls: Number((window.__cwv?.cls ?? 0).toFixed(4)),
      longtasks: window.__cwv?.longtasks ?? null,
      longtask_ms: Math.round(window.__cwv?.longtask_ms ?? 0),
      doc_height: doc.scrollHeight,
      doc_width: doc.scrollWidth,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      overflowing_elements: wide,
      sidebar: sidebar
        ? {
            height: Math.round(sidebar.getBoundingClientRect().height),
            sticky: getComputedStyle(sidebar).position,
            text_head: sidebar.innerText.split("\n").slice(0, 4).join(" / "),
          }
        : null,
      shell_class: document.querySelector("main")?.parentElement?.className ?? null,
      shell: {
        private_sidebar: !!document.body.innerText.match(/PRIVATE WORKSPACE/i),
        sign_in_button: !!document.querySelector("button.signin-btn"),
      },
      h1_count: document.querySelectorAll("h1").length,
      h1_text: [...document.querySelectorAll("h1")].map((h) => h.textContent?.trim()),
      imgs: document.querySelectorAll("img").length,
      thumbs: document.querySelectorAll('[class*="cover"], [class*="thumb"]').length,
      html_lang: document.documentElement.lang,
      lang_attrs: document.querySelectorAll("[lang]").length,
      activation: (() => {
        const t = document.querySelector('[role="tab"]');
        return t ? getComputedStyle(t).getPropertyValue("touch-action") || null : null;
      })(),
      tables: document.querySelectorAll("table").length,
    };
  });

  // Tab switch: measure how long until the panel shows content.
  const tabSwitch = await page.evaluate(async () => {
    const tabs = [...document.querySelectorAll('[role="tab"]')];
    const results = [];
    for (const tab of tabs.slice(1)) {
      const before = performance.now();
      tab.click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      results.push({
        tab: tab.textContent.trim(),
        frames_to_paint_ms: Math.round(performance.now() - before),
        rows: document.querySelectorAll('[role="tabpanel"] li.media-row').length,
      });
    }
    return results;
  });

  out.viewports[name] = {
    ...metrics,
    requests: {
      count: requests.length,
      encoded_bytes: requests.reduce((s, r) => s + (r.encoded ?? 0), 0),
      js_encoded_bytes: requests
        .filter((r) => r.url.endsWith(".js"))
        .reduce((s, r) => s + (r.encoded ?? 0), 0),
      css_encoded_bytes: requests
        .filter((r) => r.url.endsWith(".css"))
        .reduce((s, r) => s + (r.encoded ?? 0), 0),
      biggest: requests.sort((a, b) => (b.encoded ?? 0) - (a.encoded ?? 0)).slice(0, 5),
      failing: requests.filter((r) => (r.status ?? 0) >= 400),
    },
    tab_switch: tabSwitch,
  };
  await page.close();
}

await browser.close();
writeFileSync(
  new URL("./metrics.json", import.meta.url),
  `${JSON.stringify(out, null, 2)}\n`,
);
console.log(JSON.stringify(out, null, 2));
