import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { SESSION_COOKIE } from "../iroha_auth.ts";
import { main } from "../real_import_smoke.ts";

interface Fixture {
  importStatus: string;
  errorMessage?: string;
}

const fixture: Fixture = { importStatus: "completed" };

const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/api/v1/auth/session") {
      return Response.json({ setup_required: false, authenticated: false });
    }
    if (url.pathname === "/api/v1/auth/login") {
      return Response.json(
        { authenticated: true, csrf_token: "csrf-1" },
        { headers: { "Set-Cookie": `${SESSION_COOKIE}=tok-1; Path=/; HttpOnly; SameSite=Lax` } },
      );
    }
    if (url.pathname === "/api/v1/raw-files/") {
      await request.formData();
      return Response.json({ id: "raw-1", duplicate: false }, { status: 201 });
    }
    if (url.pathname === "/api/v1/imports") {
      await request.json();
      return Response.json({ id: "imp-1" }, { status: 201 });
    }
    if (url.pathname === "/api/v1/imports/imp-1") {
      return Response.json({
        id: "imp-1",
        status: fixture.importStatus,
        error_message: fixture.errorMessage,
      });
    }
    if (url.pathname === "/api/v1/activities") {
      return Response.json({ items: [{ id: "a1" }], has_more: false });
    }
    if (url.pathname.startsWith("/api/v1/activities/a1/")) {
      return Response.json([]);
    }
    return Response.json({ code: "not_found" }, { status: 404 });
  },
});
const base = `http://127.0.0.1:${server.port}`;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ris-modes-"));
const source = path.join(tempDir, "export.zip");
const savedEnv = { IROHA_USERNAME: process.env.IROHA_USERNAME, IROHA_PASSWORD: process.env.IROHA_PASSWORD };

beforeAll(() => {
  fs.writeFileSync(source, "not a real export");
  process.env.IROHA_USERNAME = "owner";
  process.env.IROHA_PASSWORD = "right";
});

afterAll(() => {
  server.stop(true);
  fs.rmSync(tempDir, { recursive: true, force: true });
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe("real_import_smoke basic mode", () => {
  test("uploads, imports, waits and reads the activity sub-resources", async () => {
    fixture.importStatus = "completed";
    fixture.errorMessage = undefined;
    expect(await main([source, "--api-base", base])).toBe(0);
  });

  test("reports a failed import and returns 1", async () => {
    fixture.importStatus = "failed";
    fixture.errorMessage = "parser exploded";
    expect(await main([source, "--api-base", base])).toBe(1);
  });

  test("returns 2 on usage errors and 1 on a missing file", async () => {
    expect(await main([source, "--nope"])).toBe(2);
    expect(await main([path.join(tempDir, "missing.zip"), "--api-base", base])).toBe(1);
  });
});
