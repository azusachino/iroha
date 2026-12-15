<script lang="ts">
  // The undated group's inner states, shared by both reading looks: the same
  // lazy-fetch states and the same three notes, so the wiring cannot drift,
  // while each look renders its own rows and note presentation through the
  // two snippets. The `<details>` shell and its styling stay with each look.
  import type { Snippet } from "svelte";
  import type { PublicBook } from "../../domain/public-book";

  let {
    books = [],
    loading = false,
    failed = false,
    note,
    rows,
  }: {
    books?: PublicBook[];
    loading?: boolean;
    failed?: boolean;
    note: Snippet<[string]>;
    rows: Snippet;
  } = $props();

  const loadingNote = "Loading books with no date…";
  const failedNote =
    "The reading list with no date is temporarily unavailable.";
  const emptyNote = "No books with no date.";
</script>

{#if loading}
  {@render note(loadingNote)}
{:else if failed}
  {@render note(failedNote)}
{:else if books.length === 0}
  {@render note(emptyNote)}
{:else}
  {@render rows()}
{/if}
