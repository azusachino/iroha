import { browser } from "$app/env";

import type { Meta } from "$lib/public/types";
import { nextTabId } from "$lib/tab-keys";

import {
  archiveSectionsFor,
  createBooksPart,
  createBooksUndatedPart,
  createMediaSections,
} from "./showcase-parts.svelte";
import { undatedCountFor, undatedStartsOpenFor } from "./showcase-view";

// The archive's tab machinery: which sections exist for this index, which one
// is open, and the lazy parts each panel reads. Kept apart from the year's
// data so a tab switch never touches the records query.
export function createShowcaseTabs(options: {
  scope: () => string;
  meta: () => Meta;
  // The extra tab a design language contributes (see archiveSectionsFor).
  extraSection?: { id: string; label: string; context: string };
}) {
  const mediaSections = createMediaSections(options.scope);
  const books = createBooksPart(options.scope);
  const booksUndated = createBooksUndatedPart();
  let booksSectionEl = $state<HTMLElement>();
  let archiveTab = $state<string>("run");

  const archiveSections = $derived(
    archiveSectionsFor(mediaSections, options.meta(), options.extraSection),
  );
  const archiveTabIds = $derived(archiveSections.map((section) => section.id));
  // A read-time lookup, so a tab click is seen by the panel in the same turn.
  const activeMedia = () =>
    mediaSections.find((section) => section.id === archiveTab);

  // A family that leaves the index must not keep the selected tab: the tablist
  // would render no selected tab and the panel nothing.
  $effect(() => {
    if (!archiveTabIds.includes(archiveTab)) archiveTab = "run";
  });
  $effect(() => {
    activeMedia()?.part.ensure();
  });

  function navigateArchiveTabs(event: KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    archiveTab = nextTabId(archiveTabIds, archiveTab, event.key) ?? archiveTab;
    const tabs = (event.currentTarget as HTMLElement).parentElement;
    tabs
      ?.querySelector<HTMLButtonElement>(`#archive-tab-${archiveTab}`)
      ?.focus();
  }

  function undatedCount(family: string): number {
    return undatedCountFor(options.meta(), family);
  }

  function undatedStartsOpen(family: string): boolean {
    return undatedStartsOpenFor(options.meta(), options.scope(), family);
  }

  function openUndated(event: Event, part: { ensure: () => void }) {
    if ((event.currentTarget as HTMLDetailsElement).open) part.ensure();
  }

  $effect(() => {
    const section = activeMedia();
    if (!section || !undatedStartsOpen(section.id)) return;
    section.undated.ensure();
  });

  $effect(() => {
    if (undatedStartsOpen("books")) booksUndated.ensure();
  });

  // The books part is requested when its tab is scrolled near, not on load.
  $effect(() => {
    const el = booksSectionEl;
    if (!el || !browser) return;
    if (typeof IntersectionObserver === "undefined") {
      books.ensure();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          books.ensure();
          observer.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  });

  // A scope change reloads the parts that are already loaded; a part that was
  // never shown stays unrequested.
  function reloadParts() {
    books.reload();
    for (const section of mediaSections)
      if (archiveTabIds.includes(section.id)) section.part.reload();
  }

  return {
    mediaSections,
    books,
    booksUndated,
    archiveSections,
    archiveTabIds,
    get activeMedia() {
      return activeMedia();
    },
    navigateArchiveTabs,
    undatedCount,
    undatedStartsOpen,
    openUndated,
    reloadParts,
    get archiveTab() {
      return archiveTab;
    },
    set archiveTab(value: string) {
      archiveTab = value;
    },
    get booksSectionEl() {
      return booksSectionEl;
    },
    set booksSectionEl(value: HTMLElement | undefined) {
      booksSectionEl = value;
    },
  };
}
