<script lang="ts">
  import { goto } from "$app/navigation";
  import { onMount } from "svelte";
  import { auth, loadSession } from "$lib/auth.svelte";
  import PublicShowcase from "$lib/components/PublicShowcase.svelte";
  import type { PageProps } from "./$types";

  // / is the public archive for everyone, and the owner's way back into the
  // cockpit: once the session resolves as signed in, replace this history
  // entry with the cockpit's Today. Nothing cockpit-side is imported here, so
  // an anonymous visit still loads only the public graph.
  let { data }: PageProps = $props();

  onMount(() => {
    void loadSession();
  });

  $effect(() => {
    if (auth.status === "ready") {
      void goto("/today", { replaceState: true });
    }
  });
</script>

<PublicShowcase initialData={data} />
