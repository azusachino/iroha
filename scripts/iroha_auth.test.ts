import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import {
  CSRF_HEADER,
  SESSION_COOKIE,
  credentialsFromEnv,
  login,
  ownerGetter,
  sessionHeaders,
} from "./iroha_auth.ts";

interface Seen {
  method: string;
  path: string;
  cookie?: string;
  csrf?: string;
}

let ownerExists = true;
let seen: Seen[] = [];

const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const url = new URL(request.url);
    seen.push({
      method: request.method,
      path: url.pathname,
      cookie: request.headers.get("cookie") ?? undefined,
      csrf: request.headers.get(CSRF_HEADER) ?? undefined,
    });
    if (request.method === "GET" && url.pathname === "/api/v1/auth/session") {
      return Response.json({ setup_required: !ownerExists, authenticated: false });
    }
    if (url.pathname === "/api/v1/auth/login" || url.pathname === "/api/v1/auth/setup") {
      const body = (await request.json()) as { password?: string };
      if (body.password !== "right") {
        return Response.json({ code: "invalid_credentials", message: "no" }, { status: 401 });
      }
      ownerExists = true;
      return Response.json(
        { authenticated: true, csrf_token: "csrf-9" },
        { headers: { "Set-Cookie": `${SESSION_COOKIE}=tok-1; Path=/; HttpOnly; SameSite=Lax` } },
      );
    }
    return Response.json({});
  },
});
const base = `http://127.0.0.1:${server.port}`;

beforeEach(() => {
  ownerExists = true;
  seen = [];
});

afterAll(() => {
  server.stop(true);
});

describe("iroha_auth", () => {
  test("login returns the session cookie and csrf token", async () => {
    expect(await login(base, { username: "owner", password: "right" })).toEqual({
      token: "tok-1",
      csrfToken: "csrf-9",
    });
  });

  test("owner requests carry the cookie and send csrf only on writes", async () => {
    const session = await login(base, { username: "owner", password: "right" });
    const get = ownerGetter(session);
    await (await get(`${base}/api/v1/metrics`)).text();
    await fetch(`${base}/api/v1/tasks`, {
      method: "POST",
      headers: sessionHeaders(session, "POST"),
      body: "{}",
    });
    const [read, write] = seen.slice(-2);
    expect(read.cookie).toBe(`${SESSION_COOKIE}=tok-1`);
    expect(read.csrf).toBeUndefined();
    expect(write.csrf).toBe("csrf-9");
  });

  test("never creates an owner unless allowed", async () => {
    ownerExists = false;
    await expect(login(base, { username: "owner", password: "right" })).rejects.toThrow();
    expect(seen.some((call) => call.path === "/api/v1/auth/setup")).toBe(false);
    await login(base, { username: "owner", password: "right", allowSetup: true });
    expect(seen.some((call) => call.path === "/api/v1/auth/setup")).toBe(true);
  });

  test("credentials come from the environment", () => {
    expect(() => credentialsFromEnv({})).toThrow(/IROHA_USERNAME/);
  });
});
