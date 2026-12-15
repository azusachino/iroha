<script lang="ts">
  import { onMount } from "svelte";
  import PublicShell from "@iroha/shared/theme-ui/grapher/PublicShell.svelte";
  import { site } from "$lib/public/site";
  import { getAuthSession } from "$lib/api/auth";

  // The public archive's own shell: no cockpit rail, no nav, no command
  // palette. The archive renders first, without waiting on any session
  // answer; only after it has rendered does one no-store session request ask
  // whether the visitor is the signed-in owner, so the shell's way in can read
  // "Open cockpit" instead of "Sign in" (the anonymous default on error, too).
  // The link only loads the cockpit bundle once the cockpit route is entered.
  let { children } = $props();

  let signedIn = $state(false);

  onMount(() => {
    void getAuthSession()
      .then((session) => {
        signedIn = session.authenticated;
      })
      .catch(() => {
        // A missing, failing or timed-out answer leaves the safe default.
        signedIn = false;
      });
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
