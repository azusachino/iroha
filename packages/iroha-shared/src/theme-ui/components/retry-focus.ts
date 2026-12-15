// Retry-then-focus: the behaviour behind a retry notice that re-renders
// a whole panel. Once the retry settles and Svelte has flushed the new
// content, keyboard focus belongs on the refreshed panel — but only if
// the user has not already moved focus somewhere else while waiting.
// Every composition (Grapher and Almanac) imports this one
// implementation, so a fix to the focus hand-off lands everywhere once.
import { tick } from "svelte";

/**
 * Run `retry`, wait for the re-render, and — if focus was left on the
 * document body or on the panel element itself — move it into the
 * panel's first `section` so keyboard users land on the refreshed
 * content instead of on a retry button the render removed. A user who
 * moved focus elsewhere, or a retry that kept its own button rendered
 * (the request failed), never has focus stolen.
 *
 * The `activeElement === panel` disjunct is only reachable when the
 * panel itself is focusable (for example the records panel carries
 * `tabindex="-1"`); call sites whose panel div is not focusable simply
 * never observe it, so one implementation serves both shapes.
 */
export async function retryThenFocusSection(
  retry: () => void | Promise<void>,
  panel: HTMLElement | undefined,
): Promise<void> {
  await retry();
  await tick();
  if (
    (document.activeElement === panel ||
      document.activeElement === document.body) &&
    panel?.isConnected
  ) {
    const region = panel.querySelector<HTMLElement>("section");
    if (region) {
      region.tabIndex = -1;
      region.focus({ preventScroll: true });
    }
  }
}
