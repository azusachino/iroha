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
    /* The archive reads in the cockpit's content measure: the same 1440px
       ceiling Shell.svelte uses for its `--shell-width`, so the public page and
       the private workspace line up instead of inventing a second width. The
       inset is the theme's page gutter, fluid between the 1rem the phone needs
       and the 2rem the desktop column gets. */
    --public-column: 1440px;
    --public-inset: clamp(var(--space-4), 4vi, var(--space-8));
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
    background: var(--bg);
    color: var(--text);
  }

  .public-main {
    flex: 1;
    min-inline-size: 0;
    inline-size: 100%;
    max-inline-size: calc(var(--public-column) + var(--public-inset) * 2);
    margin-inline: auto;
    padding-inline: var(--public-inset);
  }

  .public-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--public-inset);
    inline-size: 100%;
    max-inline-size: calc(var(--public-column) + var(--public-inset) * 2);
    margin-inline: auto;
    padding-block: var(--space-4);
    padding-inline: var(--public-inset);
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
