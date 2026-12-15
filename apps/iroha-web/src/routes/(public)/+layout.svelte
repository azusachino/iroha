<script lang="ts">
  import { onMount } from "svelte";
  import PublicShell from "@iroha/shared/theme-ui/grapher/PublicShell.svelte";
  import { site } from "$lib/public/site";
  import { auth, loadSession } from "$lib/auth.svelte";

  // The public archive's own shell: no cockpit rail, no nav, no command
  // palette. The archive renders first, without waiting on any session
  // answer; only after it has rendered does one no-store session request ask
  // whether the visitor is the signed-in owner, so the shell's way in can read
  // "Open cockpit" instead of "Sign in" (the anonymous default on error, too).
  // The link only loads the cockpit bundle once the cockpit route is entered.
  //
  // One source of truth: the shared auth store reads the session, so this
  // layout and the public root page's own loadSession() share one request on
  // `/` instead of asking the server twice. The label derives from the same
  // answer; on `/showcase` the layout is the only caller.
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
