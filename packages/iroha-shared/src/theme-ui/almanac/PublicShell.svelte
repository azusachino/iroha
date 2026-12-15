<script lang="ts">
  import type { Snippet } from "svelte";
  import Masthead from "./Masthead.svelte";
  import Rule from "./Rule.svelte";

  // Almanac's public archive shell: a centred masthead over a double rule,
  // the content column, and a quiet footer. Built from the Almanac
  // primitives (Masthead, Rule) so the Today slice reuses the same
  // nameplate. It deliberately has no rail, no navigation and no
  // private-workspace label, and it keeps the owner's way in twice: an ear
  // above the masthead, so the way in is in the first viewport even at 390px,
  // and its own copy in the footer.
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

  // The link's text is its accessible name — the same contract Grapher's
  // PublicShell holds: the session-free default is "Sign in", the safe
  // answer for an anonymous visitor, an error or a pending request; the
  // owner who is already signed in reads "Open cockpit".
  const signInLabel = $derived(signedIn ? "Open cockpit" : "Sign in");
</script>

<div class="public-site">
  <header class="public-head">
    <p class="public-ear">
      <a class="public-sign-in" href={signInHref}>{signInLabel}</a>
    </p>
    <!-- The archive's frame no longer renders a heading of its own: the
         page's single h1 is the nameplate, so the site name reads once. -->
    <Masthead kicker="Public archive" title={siteName} as="h1" />
  </header>
  <div class="public-rule">
    <Rule variant="double" />
  </div>
  <main id="main-content" class="public-main" tabindex="-1">
    {@render children()}
  </main>
  <footer class="public-footer">
    <Rule variant="single" />
    <div class="public-footer-row">
      <span>{siteName} · iroha v{version}</span>
      <a class="public-sign-in" href={signInHref}>{signInLabel}</a>
    </div>
  </footer>
</div>

<style>
  .public-site {
    /* The archive reads on Almanac's own measure: the prototype's 1180px
       broadsheet column, not the cockpit's 1440px one. The inset is the
       theme's page gutter, which themes.css already narrows at the canonical
       1024px and 640px breakpoints. */
    --almanac-column: 1180px;
    --almanac-inset: var(--gutter-page);
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
    background: var(--almanac-paper);
    color: var(--almanac-ink);
  }

  /* The masthead, the rules and the content share one column, so the
     nameplate, the archive under it and the footer line up. */
  .public-head,
  .public-rule,
  .public-main,
  .public-footer {
    inline-size: 100%;
    max-inline-size: calc(var(--almanac-column) + var(--almanac-inset) * 2);
    margin-inline: auto;
    padding-inline: var(--almanac-inset);
  }

  .public-head {
    padding-block-start: var(--space-5);
  }

  .public-ear {
    /* The owner's way in sits above the nameplate, out of the masthead's
       centre, like a newspaper's ear. */
    text-align: end;
  }

  .public-main {
    flex: 1;
    min-inline-size: 0;
    padding-block: var(--space-5) var(--space-8);
  }

  .public-footer {
    padding-block: 0 var(--space-5);
  }

  .public-footer-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--almanac-inset);
    padding-block: var(--space-4);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    color: var(--almanac-ink-muted);
  }

  .public-sign-in {
    color: var(--almanac-ink-muted);
    text-underline-offset: 0.2em;
  }

  .public-sign-in:hover {
    color: var(--almanac-ink);
  }
</style>
