// Opt a spec into a design language before any page load. The first-paint
// script in app.html keeps a stored id that names a known language and
// otherwise applies the default, Almanac on every route (ADR 0014).
// Grapher's specs call this with "grapher" so they keep testing Grapher's
// markup, and the stored choice wins on every surface.
import type { Page } from "@playwright/test";
import type { DesignLanguage } from "../src/lib/design-language";

export function useDesignLanguage(page: Page, language: DesignLanguage) {
  return page.addInitScript((stored) => {
    localStorage.setItem("iroha-design-language", stored);
  }, language);
}
