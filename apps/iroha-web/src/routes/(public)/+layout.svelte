<script lang="ts">
  import {
    isDesignLanguage,
    type DesignLanguage,
  } from "@iroha/shared/theme/themes";
  import { getPublicShell } from "@iroha/shared/theme-ui/public-registry";
  import { site } from "$lib/public/site";

  // The public archive's own shell: no cockpit rail, no nav, no command
  // palette, no session request. The sign-in link is the owner's way in, and
  // it only loads the cockpit bundle once the cockpit route is entered.
  //
  // The shell follows the effective design language, which the first-paint
  // script in app.html sets on html[data-language] before anything paints —
  // a stored choice when there is one, otherwise the route's own default
  // (Almanac on the public archive routes, ADR 0014); this layout reads it
  // once at mount. Nothing on the public path changes
  // it, so no client navigation can show the wrong shell: a visitor coming
  // back from the cockpit remounts this layout and re-reads the attribute.
  // There is no SSR or prerender in this app, but a host without a document
  // (and an unknown stored id) falls back to Grapher.
  function effectiveLanguage(): DesignLanguage {
    if (typeof document === "undefined") return "grapher";
    const attr = document.documentElement.dataset.language;
    return isDesignLanguage(attr) ? attr : "grapher";
  }

  const language = effectiveLanguage();
  const PublicShell = getPublicShell(language);

  let { children } = $props();
</script>

<PublicShell siteName={site.name} version={site.version} signInHref="/today">
  {@render children()}
</PublicShell>
