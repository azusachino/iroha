<script lang="ts">
  import type { Snippet } from "svelte";

  // The public archive's shell: a one-line bar, the content, and a quiet footer.
  // It deliberately has no rail, no navigation and no private-workspace label,
  // so a public route cannot inherit the cockpit's chrome. The bar exists so the
  // owner's way in sits in the first viewport instead of under the whole
  // archive, where the only Sign in link used to live.
  let {
    children,
    siteName,
    version,
    signInHref,
    signedIn = false,
  }: {
    children: Snippet;
    siteName: string;
    version: string;
    signInHref: string;
    signedIn?: boolean;
  } = $props();

  // The link's text is its accessible name. The session-free default is
  // "Sign in", the safe answer for an anonymous visitor, an error or a
  // pending request; the owner who is already signed in reads "Open cockpit".
  const signInLabel = $derived(signedIn ? "Open cockpit" : "Sign in");
</script>

<div class="public-site">
  <header class="public-top-bar">
    <div class="public-top-bar-inner">
      <span class="public-site-name">{siteName}</span>
      <a class="public-sign-in" href={signInHref}>{signInLabel}</a>
    </div>
  </header>
  <main id="main-content" class="public-main" tabindex="-1">
    {@render children()}
  </main>
  <footer class="public-footer">
    <span>{siteName} · iroha v{version}</span>
    <a class="public-sign-in" href={signInHref}>{signInLabel}</a>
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

  /* The bar, the content and the footer are one column, so the brand, the
     Sign in link and the archive below them share the same measure. */
  .public-top-bar-inner,
  .public-main,
  .public-footer {
    inline-size: 100%;
    max-inline-size: calc(var(--public-column) + var(--public-inset) * 2);
    margin-inline: auto;
    padding-inline: var(--public-inset);
  }

  .public-main {
    flex: 1;
    min-inline-size: 0;
  }

  .public-top-bar {
    border-block-end: 1px solid var(--border);
  }

  .public-top-bar-inner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    padding-block: var(--space-3);
    font-size: var(--type-caption);
  }

  .public-site-name {
    color: var(--text);
    font-weight: 600;
    letter-spacing: 0.01em;
  }

  .public-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--public-inset);
    padding-block: var(--space-4);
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
