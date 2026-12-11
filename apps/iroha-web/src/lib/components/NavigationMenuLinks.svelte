<script lang="ts">
  import type { NavigationItem } from "$lib/navigation";
  import { navItemIcons } from "$lib/nav-icons";

  let {
    items,
    active,
    onNavigate,
  }: {
    items: readonly NavigationItem[];
    active: (href: string) => boolean;
    onNavigate: () => void;
  } = $props();
</script>

{#each items as item}
  {@const ItemIcon = navItemIcons[item.id]}
  <a
    class:active={active(item.href)}
    aria-current={active(item.href) ? "page" : undefined}
    href={item.href}
    onclick={onNavigate}
  >
    <span class="nav-item-title">
      {#if ItemIcon}
        <ItemIcon size={14} aria-hidden="true" />
      {/if}
      <strong>{item.label}</strong>
    </span>
    <small>{item.hint}</small>
  </a>
{/each}

<style>
  .nav-item-title {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
  }

  .nav-item-title :global(svg) {
    flex-shrink: 0;
    color: var(--text-muted);
    transition: color var(--motion-micro);
  }

  a:hover .nav-item-title :global(svg),
  a.active .nav-item-title :global(svg) {
    color: var(--accent);
  }

  a {
    display: grid;
    gap: 0.18rem;
    min-width: 0;
    padding: 0.55rem 0.65rem;
    border-radius: calc(var(--radius) - 4px);
    color: var(--text);
    text-decoration: none;
  }

  a:hover,
  a.active {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--text);
  }

  small {
    min-width: 0;
    color: var(--text-muted);
    font-size: 0.68rem;
  }
</style>
