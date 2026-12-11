<script lang="ts">
  import { onMount } from "svelte";
  import { initThemeWatcher } from "$lib/theme";
  import "./app.css";

  // What the public archive and the cockpit both need: the shared stylesheet,
  // the light/dark watcher and the skip link. The design-language provider
  // belongs to the cockpit: importing it here would put every Grapher
  // composition (and the cockpit's route chunks) in the public first load.
  let { children } = $props();

  onMount(() => {
    document.getElementById("public-bootstrap-status")?.remove();
    return initThemeWatcher();
  });
</script>

<a class="jump-link" href="#main-content">Skip to main content</a>
{@render children()}

<style>
  .jump-link {
    position: fixed;
    top: 0.5rem;
    left: 0.5rem;
    z-index: 100;
    min-height: 2rem;
    padding: 0.45rem 0.7rem;
    transform: translateY(calc(-100% - 1rem));
    border: 2px solid var(--color-focus);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    font-weight: 700;
  }

  .jump-link:focus {
    transform: translateY(0);
  }
</style>
