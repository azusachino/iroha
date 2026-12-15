<script lang="ts">
  // The visible design-language control, living in the user menu: the
  // registry's languages with Almanac labelled as the preview it is.
  // Selecting through the theme context keeps the provider, the document
  // attribute and the stored choice in step; persistence and first paint
  // stay the layout's job.
  import { useTheme } from "@iroha/shared/theme-ui/context.svelte";
  import type { DesignLanguage } from "@iroha/shared/theme/themes";

  const themeContext = useTheme();
  const DESIGN_OPTIONS: { id: DesignLanguage; label: string }[] = [
    { id: "grapher", label: "Grapher" },
    { id: "almanac", label: "Almanac (preview)" },
  ];
  const language = $derived(themeContext ? themeContext.language() : "grapher");

  function selectLanguage(next: DesignLanguage) {
    themeContext?.select(next);
  }
</script>

<div class="design-group" role="group" aria-label="Design">
  <p class="design-label">Design</p>
  {#each DESIGN_OPTIONS as option (option.id)}
    <button
      type="button"
      role="menuitemradio"
      aria-checked={language === option.id}
      onclick={() => selectLanguage(option.id)}
    >
      <span class="design-swatch" data-language={option.id} aria-hidden="true"
      ></span>
      {option.label}
    </button>
  {/each}
</div>

<style>
  .design-group {
    padding: 0.35rem 0.6rem 0.45rem;
    margin-bottom: 0.25rem;
    border-bottom: 1px solid var(--border);
  }

  .design-label {
    margin: 0 0 0.2rem;
    color: var(--text-muted);
    font-size: 0.72rem;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  .design-group button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-height: 2.2rem;
    padding: 0 0.4rem;
    border: 0;
    border-radius: calc(var(--radius) - 4px);
    background: none;
    color: var(--text);
    font: inherit;
    font-size: 0.88rem;
    text-align: left;
    cursor: pointer;
  }

  .design-group button:hover,
  .design-group button:focus-visible {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }

  .design-group button[aria-checked="true"] {
    font-weight: 700;
  }

  .design-swatch {
    width: 0.9rem;
    height: 0.9rem;
    border-radius: 50%;
    border: 1px solid var(--border);
    flex: 0 0 auto;
  }

  .design-swatch[data-language="grapher"] {
    background: var(--theme-swatch, var(--accent));
  }

  .design-swatch[data-language="almanac"] {
    background: var(--almanac-accent, var(--accent));
  }
</style>
