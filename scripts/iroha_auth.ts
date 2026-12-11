/**
 * Owner-session login for scripts that call Iroha's private API (ADR-0008).
 *
 * Every private /api/v1 route needs the owner session cookie, and state-changing
 * requests also need the session's CSRF token. Scripts call `login()` once and
 * then wrap `fetch` with `ownerFetch(session)`.
 *
 * Credentials come from IROHA_USERNAME and IROHA_PASSWORD. Only disposable
 * local stacks may create the owner (`allowSetup`); against a real deployment a
 * missing owner is an error, never an implicit setup.
 */

export const SESSION_COOKIE = "iroha_session";
export const CSRF_HEADER = "X-CSRF-Token";
export const USERNAME_ENV = "IROHA_USERNAME";
export const PASSWORD_ENV = "IROHA_PASSWORD";
const TIMEOUT_MS = 15_000;

export interface OwnerSession {
  token: string;
  csrfToken: string;
}

export interface JsonResponse {
  headers: Headers;
  body: Record<string, unknown>;
}

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export function credentialsFromEnv(
  env: Record<string, string | undefined> = process.env,
): [string, string] {
  const username = env[USERNAME_ENV] ?? "";
  const password = env[PASSWORD_ENV] ?? "";
  if (!username || !password) {
    throw new Error(`set ${USERNAME_ENV} and ${PASSWORD_ENV} to log in to Iroha`);
  }
  return [username, password];
}

async function jsonRequest(
  url: string,
  payload?: Record<string, string>,
  fetcher: Fetcher = fetch,
): Promise<JsonResponse> {
  const response = await fetcher(url, {
    method: payload === undefined ? "GET" : "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await response.text();
  return { headers: response.headers, body: text ? JSON.parse(text) : {} };
}

function sessionCookie(headers: Headers): string {
  for (const value of headers.getSetCookie()) {
    const match = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]*)`).exec(value);
    if (match) {
      return match[1];
    }
  }
  return "";
}

export interface LoginOptions {
  username?: string;
  password?: string;
  allowSetup?: boolean;
  fetcher?: Fetcher;
}

/** Log in (or, on a disposable stack, create the owner) and return the session. */
export async function login(apiBase: string, options: LoginOptions = {}): Promise<OwnerSession> {
  let { username, password } = options;
  if (username === undefined || password === undefined) {
    [username, password] = credentialsFromEnv();
  }
  const base = apiBase.replace(/\/$/, "");
  const { body: state } = await jsonRequest(`${base}/api/v1/auth/session`, undefined, options.fetcher);
  let path = "/api/v1/auth/login";
  if (state.setup_required) {
    if (!options.allowSetup) {
      throw new Error("Iroha has no owner account yet; create it in the web app first");
    }
    path = "/api/v1/auth/setup";
  }
  const { headers, body } = await jsonRequest(
    base + path,
    { username, password },
    options.fetcher,
  );
  const token = sessionCookie(headers);
  if (!token || !body.csrf_token) {
    throw new Error(`${path} did not return a session`);
  }
  return { token, csrfToken: String(body.csrf_token) };
}

/** Headers that carry the owner session; the CSRF token only for state-changing methods. */
export function sessionHeaders(session: OwnerSession, method = "GET"): Record<string, string> {
  const headers: Record<string, string> = { Cookie: `${SESSION_COOKIE}=${session.token}` };
  if (method !== "GET" && method !== "HEAD") {
    headers[CSRF_HEADER] = session.csrfToken;
  }
  return headers;
}

export type Getter = (url: string, timeoutMs?: number) => Promise<Response>;

/** A GET helper that carries the owner session, standing in for requests.Session. */
export function ownerGetter(session: OwnerSession, fetcher: Fetcher = fetch): Getter {
  return (url, timeoutMs = 10_000) =>
    fetcher(url, {
      headers: { Accept: "application/json", ...sessionHeaders(session) },
      signal: AbortSignal.timeout(timeoutMs),
    });
}
