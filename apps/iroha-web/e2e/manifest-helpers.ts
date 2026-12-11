// Build-manifest lookups shared by the map specs. The bundler names chunks by
// content hash and moves route nodes around, so locate what the current build
// actually emits -- the chunk whose name or source path is the map module, the
// node the generated app entry assigns to a route -- instead of remembering keys.
import { existsSync, readFileSync } from "node:fs";

type ManifestEntry = {
  file?: string;
  name?: string;
  src?: string;
  imports?: string[];
  dynamicImports?: string[];
};

const appRoot = new URL("../", import.meta.url);
const manifestUrl = new URL(
  "./.svelte-kit/output/client/.vite/manifest.json",
  appRoot,
);

export const manifest: Record<string, ManifestEntry> = existsSync(manifestUrl)
  ? JSON.parse(readFileSync(manifestUrl, "utf8"))
  : {};

// A build may key a module by its source path (`src/lib/maplibre.ts`), by a
// named chunk (`name: "maplibre"`), or by a hashed key with no name at all.
function entryKeys(suffix: string, name: string): string[] {
  return Object.keys(manifest).filter(
    (key) =>
      key.endsWith(suffix) ||
      manifest[key].src?.endsWith(suffix) ||
      manifest[key].name === name,
  );
}

function entryFiles(keys: string[]): string[] {
  return [
    ...new Set(
      keys
        .map((key) => manifest[key].file)
        .filter((file): file is string => !!file),
    ),
  ];
}

const mapLibraryKeys = entryKeys("src/lib/maplibre.ts", "maplibre");
const detailLibraryKeys = entryKeys(
  "src/lib/components/ActivityDetailView.svelte",
  "ActivityDetailView",
);

export const mapLibraryFiles = entryFiles(mapLibraryKeys);
export const detailLibraryFiles = entryFiles(detailLibraryKeys);

export function isMapLibrary(url: string): boolean {
  const path = new URL(url).pathname;
  return (
    /\/src\/lib\/maplibre\.ts$/.test(path) ||
    mapLibraryFiles.some((file) => path.endsWith(`/${file}`))
  );
}

export function isDetailLibrary(url: string): boolean {
  const path = new URL(url).pathname;
  return (
    /\/src\/lib\/components\/ActivityDetailView\.svelte$/.test(path) ||
    detailLibraryFiles.some((file) => path.endsWith(`/${file}`))
  );
}

// The generated app entry holds SvelteKit's route table: route id -> node
// index. Its `src` is in the Vite manifest, so the path is the build's own.
function appEntrySource(): string | undefined {
  const key = Object.keys(manifest).find(
    (entry) => manifest[entry].name === "entry/app",
  );
  const src = key ? manifest[key].src : undefined;
  if (!src) return undefined;
  const path = new URL(src, appRoot);
  return existsSync(path) ? readFileSync(path, "utf8") : undefined;
}

// The manifest entry for the page node of a route id such as "/(public)".
export function routeNodeKey(routeId: string): string | undefined {
  const source = appEntrySource();
  if (!source) return undefined;
  const escaped = routeId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const index = source.match(
    new RegExp(`"${escaped}"\\s*:\\s*\\[\\s*(\\d+)`),
  )?.[1];
  if (index === undefined) return undefined;
  const node = `nodes/${index}`;
  return Object.keys(manifest).find(
    (key) =>
      manifest[key].name === node ||
      manifest[key].src?.endsWith(`/${node}.js`) ||
      key.endsWith(`/${node}.js`),
  );
}

function staticKeys(start: string): Set<string> {
  const seen = new Set<string>();
  const queue = [start];
  while (queue.length > 0) {
    const key = queue.pop() as string;
    if (seen.has(key)) continue;
    seen.add(key);
    queue.push(...(manifest[key]?.imports ?? []));
  }
  return seen;
}

// Files the browser fetches with the page: the page node and everything it and
// its static imports pull in.
export function staticFiles(start: string): string[] {
  return [...staticKeys(start)]
    .map((key) => manifest[key]?.file)
    .filter((file): file is string => !!file);
}

// Files reachable from the page only after crossing at least one dynamic
// import edge -- the deferred half of the graph, which loading the page does
// not request.
export function deferredFiles(start: string): string[] {
  const loaded = staticKeys(start);
  const deferred = new Set<string>();
  const queue = [...loaded].flatMap(
    (key) => manifest[key]?.dynamicImports ?? [],
  );
  while (queue.length > 0) {
    const key = queue.pop() as string;
    if (deferred.has(key) || loaded.has(key)) continue;
    deferred.add(key);
    queue.push(
      ...(manifest[key]?.imports ?? []),
      ...(manifest[key]?.dynamicImports ?? []),
    );
  }
  return [...deferred]
    .map((key) => manifest[key]?.file)
    .filter((file): file is string => !!file);
}
