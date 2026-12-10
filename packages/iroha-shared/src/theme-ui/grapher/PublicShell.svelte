<script lang="ts">
  import type { Snippet } from "svelte";

  // The public archive's shell: content and a quiet footer. It deliberately has
  // no rail, no navigation and no private-workspace label, so a public route
  // cannot inherit the cockpit's chrome.
  let {
    children,
    siteName,
    version,
    signInHref,
  }: {
    children: Snippet;
    siteName: string;
    version: string;
    signInHref: string;
  } = $props();
</script>

<div class="public-site">
  <main id="main-content" class="public-main" tabindex="-1">
    {@render children()}
  </main>
  <footer class="public-footer">
    <span>{siteName} · iroha v{version}</span>
    <a class="public-sign-in" href={signInHref}>Sign in</a>
  </footer>
</div>

<style>
  .public-site {
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
    background: var(--bg);
    color: var(--text);
  }

  .public-main {
    flex: 1;
    min-width: 0;
  }

  .public-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--gutter-page);
    padding: var(--space-4) var(--gutter-page);
    border-top: 1px solid var(--border);
    color: var(--text-muted);
    font-size: var(--type-caption);
  }

  .public-sign-in {
    color: var(--text-muted);
    text-underline-offset: 0.2em;
  }

  .public-sign-in:hover {
    color: var(--text);
  }
</style>
