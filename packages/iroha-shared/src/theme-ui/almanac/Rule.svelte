<script lang="ts">
  // An Almanac separator drawn from the rule tokens: `single` is the soft
  // hairline between entries and above the footer, `double` is the strong
  // double rule a nameplate sits over. The element carries no height of its
  // own beyond the drawn rule.
  let {
    variant = "single",
  }: {
    variant?: "single" | "double";
  } = $props();
</script>

<div class="rule" data-variant={variant} aria-hidden="true"></div>

<style>
  .rule[data-variant="single"] {
    border-block-start: 1px solid var(--almanac-rule-soft);
  }

  .rule[data-variant="double"] {
    border-block-end: 3px double var(--almanac-rule);
  }
</style>
