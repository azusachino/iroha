<script lang="ts">
  import { onMount } from "svelte";
  import {
    isDesignLanguage,
    type DesignLanguage,
  } from "@iroha/shared/theme/themes";
  import { getPublicShell } from "@iroha/shared/theme-ui/public-registry";
  import { site } from "$lib/public/site";
  import { auth, loadSession } from "$lib/auth.svelte";

  // The public archive's own shell: no cockpit rail, no nav, no command
  // palette. The shell follows the effective design language, which the
  // first-paint script in app.html sets on html[data-language] before
  // anything paints — a stored choice when there is one, otherwise the
  // route's own default (Almanac on the public archive routes, ADR 0014);
  // this layout reads it once at mount, and nothing on the public path
  // changes it, so no client navigation can show the wrong shell. A host
  // without a document (and an unknown stored id) falls back to Grapher.
  function effectiveLanguage(): DesignLanguage {
    if (typeof document === "undefined") return "grapher";
    const attr = document.documentElement.dataset.language;
    return isDesignLanguage(attr) ? attr : "grapher";
  }

  const language = effectiveLanguage();
  const PublicShell = getPublicShell(language);

  // The archive renders first, without waiting on any session answer; only
  // after it has rendered does one no-store session request ask whether the
  // visitor is the signed-in owner, read through the shared auth store so
  // this layout and the public root page's own loadSession() share one
  // request. The shell's way in reads "Open cockpit" for the owner and
  // "Sign in" otherwise — the anonymous default on error and while pending,
  // so it is never wrong. The link only loads the cockpit bundle once the
  // cockpit route is entered.
  let { children } = $props();

  let signedIn = $derived(auth.status === "ready");

  onMount(() => {
    void loadSession();
  });
</script>

<PublicShell
  siteName={site.name}
  version={site.version}
  signInHref="/today"
  {signedIn}
>
  {@render children()}
</PublicShell>
