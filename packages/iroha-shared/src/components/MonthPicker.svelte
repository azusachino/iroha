<script lang="ts">
  import { onMount } from "svelte";
  import { ChevronLeft, ChevronRight } from "@lucide/svelte";
  import { DISPLAY_LOCALE } from "../format/locale";
  import { currentMonth } from "../format/month";

  const monthNames = Array.from({ length: 12 }, (_, index) =>
    new Date(Date.UTC(2026, index, 1)).toLocaleDateString(DISPLAY_LOCALE, {
      month: "short",
      timeZone: "UTC",
    }),
  );

  let { month, onChoose }: { month: string; onChoose: (value: string) => void } =
    $props();

  let pickerYear = $state(Number(month.slice(0, 4)));
  let popover: HTMLDivElement;
  const focusableMonthIndex = $derived(
    Number(month.slice(0, 4)) === pickerYear
      ? Number(month.slice(5, 7)) - 1
      : 0,
  );

  onMount(() => {
    const selected = popover?.querySelector<HTMLButtonElement>(
      "button[aria-selected='true']",
    );
    (selected ?? popover?.querySelector<HTMLButtonElement>("button"))?.focus();
  });

  function handleMonthGridKeydown(event: KeyboardEvent) {
    const buttons = popover
      ? Array.from(
          popover.querySelectorAll<HTMLButtonElement>(".month-grid button"),
        )
      : [];
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0) return;

    const next =
      event.key === "ArrowLeft"
        ? current - 1
        : event.key === "ArrowRight"
          ? current + 1
          : event.key === "ArrowUp"
            ? current - 3
            : event.key === "ArrowDown"
              ? current + 3
              : event.key === "Home"
                ? 0
                : event.key === "End"
                  ? buttons.length - 1
                  : -1;
    if (next < 0 || next >= buttons.length) return;
    event.preventDefault();
    event.stopPropagation();
    buttons[next]?.focus();
  }
</script>

<div
  class="month-popover"
  bind:this={popover}
  role="dialog"
  aria-modal="true"
  aria-label="Choose a month"
>
  <header>
    <button
      class="year-step"
      type="button"
      aria-label="Previous year"
      onclick={() => (pickerYear -= 1)}
    >
      <ChevronLeft size={16} />
    </button>
    <strong>{pickerYear}</strong>
    <button
      class="year-step"
      type="button"
      aria-label="Next year"
      onclick={() => (pickerYear += 1)}
    >
      <ChevronRight size={16} />
    </button>
  </header>
  <div
    class="month-grid"
    role="grid"
    aria-label={`Months in ${pickerYear}`}
    onkeydown={handleMonthGridKeydown}
  >
    {#each monthNames as label, index}
      {@const value = `${pickerYear}-${String(index + 1).padStart(2, "0")}`}
      <button
        type="button"
        role="gridcell"
        class:selected={value === month}
        class:current={value === currentMonth()}
        aria-label={`${label} ${pickerYear}`}
        aria-selected={value === month}
        aria-current={value === currentMonth() ? "date" : undefined}
        tabindex={index === focusableMonthIndex ? 0 : -1}
        onclick={() => onChoose(value)}
      >
        {label}
      </button>
    {/each}
  </div>
  <button class="today" type="button" onclick={() => onChoose(currentMonth())}>
    Jump to today
  </button>
</div>

<style>
  button {
    font: inherit;
  }

  .year-step {
    display: grid;
    place-items: center;
    border: 0;
    border-radius: calc(var(--radius) - 5px);
    background: transparent;
    color: var(--text-muted);
    padding: 0;
    cursor: pointer;
  }

  .year-step:hover,
  .year-step:focus-visible {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--accent);
  }

  .month-popover {
    position: absolute;
    z-index: 20;
    top: calc(100% + 0.5rem);
    left: 50%;
    width: 15rem;
    padding: 0.75rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--glass-surface-strong, var(--surface-2));
    backdrop-filter: blur(calc(var(--glass-blur, 0) / 2))
      saturate(var(--glass-saturate, 100%));
    box-shadow:
      var(--glass-highlight, none),
      var(--tile-shadow);
    transform: translateX(-50%);
  }

  @media (prefers-reduced-transparency: reduce) {
    .month-popover {
      background: var(--surface-2);
      backdrop-filter: none;
    }
  }

  .month-popover header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.55rem;
    color: var(--text);
  }

  .year-step {
    width: 1.8rem;
    height: 1.8rem;
  }

  .month-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.3rem;
  }

  .month-grid button,
  .today {
    min-height: 2.15rem;
    border: 1px solid transparent;
    border-radius: calc(var(--radius) - 6px);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
    font-size: 0.76rem;
  }

  .month-grid button:hover,
  .month-grid button:focus-visible,
  .month-grid button.current {
    border-color: color-mix(in srgb, var(--accent) 45%, transparent);
    color: var(--text);
  }

  .month-grid button.selected {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent, #08131a);
    font-weight: 700;
  }

  .today {
    width: 100%;
    margin-top: 0.65rem;
    border-color: var(--border);
    color: var(--accent);
  }

  .today:hover,
  .today:focus-visible {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }

  @media (max-width: 640px) {
    .month-popover {
      left: 0;
      transform: none;
    }
  }
</style>
