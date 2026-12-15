<script lang="ts">
  // The Almanac briefing lede: one paragraph whose first letter is set as a
  // drop cap in the accent, the prototype's `.lede::first-letter`.
  let { text }: { text: string } = $props();
  // A leading digit is a figure, not a word: ::first-letter would split
  // "512 of 600 kcal" into a "5" cap over a "12 of 600" line, misreading the
  // record's own number. A letter-led briefing keeps the cap; a digit-led
  // one sets plainly.
  const cap = $derived(!/^\d/.test(text));
</script>

<p class="lede" class:cap>{text}</p>

<style>
  .lede {
    margin: var(--space-2) 0 0;
    font-family: var(--almanac-font-serif);
    font-size: var(--almanac-type-subhead);
    line-height: 1.55;
    color: var(--almanac-ink);
    overflow-wrap: anywhere;
  }
  .lede.cap::first-letter {
    float: left;
    font-size: 3.2em;
    line-height: 0.85;
    padding: 0.06em 0.12em 0 0;
    font-weight: 700;
    color: var(--almanac-accent);
  }
</style>
