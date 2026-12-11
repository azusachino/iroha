/** Stream an Apple Health export's export.xml out of its zip, one line at a time. */

/** The first entry in the archive whose name ends with `export.xml`. */
export function exportEntryName(zipPath: string): string {
  const listing = Bun.spawnSync(["unzip", "-Z1", zipPath], { stdout: "pipe", stderr: "pipe" });
  if (listing.exitCode !== 0) {
    throw new Error(`cannot list ${zipPath}: ${listing.stderr.toString().trim()}`);
  }
  const name = listing.stdout
    .toString()
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.endsWith("export.xml"));
  if (!name) {
    throw new Error(`${zipPath} has no export.xml`);
  }
  return name;
}

// An Apple Health export is ~900MB, so it is streamed through `unzip -p` rather
// than buffered or pulled in through a zip dependency.
export async function* exportLines(zipPath: string): AsyncGenerator<string> {
  const entry = exportEntryName(zipPath);
  const proc = Bun.spawn(["unzip", "-p", zipPath, entry], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of proc.stdout as ReadableStream<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline = buffer.indexOf("\n");
    while (newline !== -1) {
      yield buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf("\n");
    }
  }
  buffer += decoder.decode();
  if (buffer) {
    yield buffer;
  }
  const code = await proc.exited;
  if (code !== 0) {
    throw new Error(`unzip exited ${code}: ${(await new Response(proc.stderr).text()).trim()}`);
  }
}

/** Attribute map for one XML start tag, e.g. `<Record type="..." value="62">`. */
export function attrs(line: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of line.matchAll(/([A-Za-z]+)="([^"]*)"/g)) {
    found.set(match[1], match[2]);
  }
  return found;
}
