<script lang="ts">
  import PublicShell from "@iroha/shared/theme-ui/grapher/PublicShell.svelte";
  import { site } from "$lib/public/site";

  // The public archive's own shell: no cockpit rail, no nav, no command
  // palette, no session request. The sign-in link is the owner's way in, and
  // it only loads the cockpit bundle once the cockpit route is entered.
  let { children } = $props();
</script>

<PublicShell siteName={site.name} version={site.version} signInHref="/today">
  {@render children()}
</PublicShell>
