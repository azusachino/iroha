<script lang="ts">
  import type { ShellThemeProps } from "../../view-contracts/shell-view";
  import Rule from "./Rule.svelte";

  // Almanac's cockpit shell: the editorial broadsheet frame around every
  // cockpit page — a slim ear row (the host brand left, the host actions
  // right) over a centred small-caps navigation band, the strong double
  // rule under it, the page column on the archive's 1180px measure, and a
  // quiet ruled footer. It implements the same ShellThemeProps contract as
  // Grapher's shell and paints the page surface (paper, ink, rules) for the
  // whole cockpit viewport; pages render inside it, so pages not yet ported
  // keep Grapher's compositions on the Almanac surface. The host owns the
  // brand, nav and actions markup and every interaction — same routes, same
  // accessible names, same keyboard behaviour, `aria-current` still marks
  // the current page — the shell owns placement and decoration only, the
  // same split every registered language's shell holds. `Masthead` is
  // deliberately absent: cockpit pages own their single h1 (Today renders
  // the nameplate), so the frame must not compete with one.
  let { children, theme, brand, nav, actions }: ShellThemeProps = $props();
</script>

<div class="almanac-site" data-theme={theme} data-shell="almanac">
  <header class="almanac-head">
    <div class="head-ear">
      {@render brand()}
      <div class="appbar-actions">{@render actions()}</div>
    </div>
    <Rule variant="single" />
    <div class="head-nav">{@render nav()}</div>
    <Rule variant="double" />
  </header>
  <div class="almanac-body">{@render children()}</div>
  <footer class="almanac-foot">
    <Rule variant="single" />
    <div class="foot-row">
      <span>iroha / personal data archive</span>
      <span>Every value remains traceable to imported evidence.</span>
    </div>
  </footer>
</div>

<style>
  .almanac-site {
    /* The cockpit reads on Almanac's own measure: the prototype's 1180px
       broadsheet column, like the public archive's shell. The inset is the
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

  /* The ear, the nav band, the page and the footer share one column, so the
     brand, the navigation and every page line up on the broadsheet measure. */
  .almanac-head,
  .almanac-body,
  .almanac-foot {
    inline-size: 100%;
    max-inline-size: calc(var(--almanac-column) + var(--almanac-inset) * 2);
    margin-inline: auto;
    padding-inline: var(--almanac-inset);
  }

  .almanac-head {
    padding-block-start: var(--space-3);
  }

  .head-ear {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    padding-block-end: var(--space-3);
  }

  .head-nav {
    padding-block: var(--space-1);
  }

  .almanac-body {
    flex: 1;
    min-inline-size: 0;
    padding-block: var(--space-5) var(--space-8);
  }

  .almanac-foot {
    padding-block: 0 var(--space-5);
  }

  .foot-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-1) var(--space-4);
    padding-block: var(--space-3);
    color: var(--almanac-ink-muted);
    font-family: var(--almanac-font-serif);
    font-size: var(--type-caption);
    font-style: italic;
  }

  /* --- The host markup, dressed for the broadsheet --- */

  /* The nav band: a centred, wrapping row of small-caps entries, the current
     page underlined in the accent — the prototype's `nav a.on`. The band's
     links are host anchors and the disclosure menus are the shared
     NavigationMenu; the shell only restyles them. */
  .almanac-head :global(.main-nav) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.1rem 1.6rem;
    margin: 0;
    padding: 0.2rem 0;
    border: 0;
    border-radius: 0;
    background: transparent;
  }

  .almanac-head :global(.main-nav > a),
  .almanac-head :global(.navigation-menu > .navigation-trigger) {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.4rem 0.1rem;
    border: 0;
    border-block-end: 2px solid transparent;
    border-radius: 0;
    background: none;
    color: var(--almanac-ink-muted);
    font-family: var(--font-sans);
    font-size: var(--type-caption);
    font-weight: 600;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    text-align: center;
    text-decoration: none;
    transition:
      color var(--motion-micro),
      border-color var(--motion-micro);
  }

  /* The prototype's nav carries no icons; the labels are the nav. */
  .almanac-head :global(.main-nav > a svg),
  .almanac-head :global(.navigation-menu > .navigation-trigger > svg) {
    display: none;
  }

  .almanac-head :global(.main-nav > a:hover),
  .almanac-head :global(.navigation-menu > .navigation-trigger:hover) {
    background: none;
    color: var(--almanac-ink);
  }

  .almanac-head :global(.main-nav > a.active),
  .almanac-head :global(.navigation-menu.active > .navigation-trigger) {
    border-block-end-color: var(--almanac-accent);
    background: none;
    color: var(--almanac-accent);
  }

  .almanac-head :global(.main-nav > a.active svg),
  .almanac-head :global(.navigation-menu.active > .navigation-trigger svg) {
    color: var(--almanac-accent);
  }

  .almanac-head :global(.navigation-menu) {
    width: auto;
  }

  /* A group's popover opens on the paper: a hairline-ruled card instead of
     the glass panel, with the accent wash on its rows. */
  .almanac-head :global(.navigation-menu.floating .navigation-popover) {
    border: 1px solid var(--almanac-rule-soft);
    background: var(--almanac-paper);
    color: var(--almanac-ink);
    box-shadow: 0 12px 32px rgb(0 0 0 / 0.28);
    backdrop-filter: none;
  }

  .almanac-head :global(.navigation-menu.floating .navigation-popover a) {
    border-radius: 0;
    color: var(--almanac-ink);
  }

  .almanac-head :global(.navigation-menu.floating .navigation-popover a small) {
    color: var(--almanac-ink-muted);
  }

  .almanac-head :global(
      .navigation-menu.floating .navigation-popover a:hover
    ),
  .almanac-head :global(
      .navigation-menu.floating .navigation-popover a.active
    ) {
    background: color-mix(
      in srgb,
      var(--almanac-accent) 10%,
      var(--almanac-paper)
    );
  }

  /* The action controls read as stamped plates on the paper: square corners
     (the tokens already set --radius: 0), a hairline rule, ink labels. */
  .almanac-head :global(.appbar-actions .command-trigger),
  .almanac-head :global(.appbar-actions .theme-toggle),
  .almanac-head :global(.appbar-actions .user-menu > .user-menu-trigger) {
    border-color: var(--almanac-rule-soft);
    background: var(--almanac-paper);
    color: var(--almanac-ink-muted);
    transition:
      border-color var(--motion-micro),
      color var(--motion-micro);
  }

  .almanac-head :global(.appbar-actions .command-trigger kbd) {
    border-color: var(--almanac-rule-soft);
    background: color-mix(
      in srgb,
      var(--almanac-rule-soft) 45%,
      var(--almanac-paper)
    );
    color: var(--almanac-ink);
  }

  .almanac-head :global(.appbar-actions .command-trigger:hover),
  .almanac-head :global(.appbar-actions .theme-toggle:hover),
  .almanac-head :global(.appbar-actions .user-menu > .user-menu-trigger:hover) {
    border-color: var(--almanac-accent);
    background: var(--almanac-paper);
    color: var(--almanac-ink);
  }

  @media (max-width: 640px) {
    .head-ear {
      align-items: flex-start;
      flex-direction: column;
    }

    .head-ear :global(.appbar-actions) {
      align-items: center;
      justify-content: flex-end;
    }

    .head-nav :global(.main-nav) {
      gap: 0 1.1rem;
    }
  }
</style>
