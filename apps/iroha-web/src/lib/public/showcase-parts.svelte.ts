import type { Meta } from "$lib/public/types";
import type { PublicMediaEntry } from "@iroha/shared/domain/public-media";
import { familiesWithRecords } from "$lib/public/showcase-helpers";
import { createLazyPart } from "$lib/public/lazy-part.svelte";
import { createUndatedPart } from "$lib/public/undated-part.svelte";
import { publicPartPath } from "$lib/public/scope";
import type { Book } from "$lib/public/types";

// The archive's tabs: one run tab, one reading tab, and one per media family.
// Adding an entry here adds a whole tab, panel and fetch.
const MEDIA_SECTION_CONFIGS = [
  {
    id: "anime",
    label: "Anime",
    context: "A record of anime watched",
    empty: "No anime records yet.",
    unavailable: "Anime list is temporarily unavailable.",
  },
  {
    id: "games",
    label: "Games",
    context: "A record of games played",
    empty: "No game records yet.",
    unavailable: "Game list is temporarily unavailable.",
  },
  {
    id: "manga",
    label: "Manga",
    context: "A record of manga and light novels read",
    note: "Volumes: progress counts volumes read.",
    empty: "No manga records yet.",
    unavailable: "Manga list is temporarily unavailable.",
  },
] as const;

export function createMediaSections(scope: () => string) {
  return MEDIA_SECTION_CONFIGS.map((config) => ({
    ...config,
    part: createLazyPart<PublicMediaEntry>(() =>
      publicPartPath(config.id, scope()),
    ),
    undated: createUndatedPart<PublicMediaEntry>(config.id),
  }));
}

export type MediaSection = ReturnType<typeof createMediaSections>[number];

export function createBooksPart(scope: () => string) {
  // Each part is fetched once, when its tab is first shown.
  return createLazyPart<Book>(() => publicPartPath("books", scope()));
}

// The books panel's undated group is a second, scope-independent part: the
// Year control offers calendar years only, so an undated book is reachable
// from the panel that holds reading, never as a year.
export function createBooksUndatedPart() {
  return createUndatedPart<Book>("books");
}

export function archiveSectionsFor(
  mediaSections: MediaSection[],
  meta: Meta,
  // The extra tab a design language contributes (Almanac's "How it works"),
  // selected by the caller through the public registry. Undefined keeps the
  // list the archive's data tabs only.
  extraSection?: { id: string; label: string; context: string },
) {
  const mediaFamilies = familiesWithRecords(meta);
  const mediaTabIds: string[] = mediaSections.map((section) => section.id);
  const sections = [
    { id: "run", label: "Run", context: "" },
    { id: "books", label: "Books", context: "A record of books and reading" },
    ...mediaSections,
  ]
    .filter(
      (section) =>
        !mediaTabIds.includes(section.id) || mediaFamilies.has(section.id),
    )
    .map((section) => ({
      id: section.id as string,
      label: section.label,
      context: section.context,
    }));
  return extraSection ? [...sections, extraSection] : sections;
}

export type ArchiveSection = ReturnType<typeof archiveSectionsFor>[number];
export type ArchiveTab = string;
