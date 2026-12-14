import { API_BASE, IROHA_TIMEZONE } from "../config";

export function setTimezone(
  query: URLSearchParams,
  timezone = IROHA_TIMEZONE,
): void {
  query.set("timezone", timezone);
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

// One keyset page. `next_cursor` is null when no further rows exist.
export interface Page<T> {
  items: T[];
  next_cursor: string | null;
  has_more: boolean;
  status_counts?: Record<string, number>;
  active_count?: number;
}
// The owner session lives in an HttpOnly cookie; the CSRF token that must
// accompany state-changing requests is kept in memory only (ADR-0008).
let csrfToken = "";

export function setCsrfToken(token: string): void {
  csrfToken = token;
}

// Fired when the server reports the session is missing or expired, so the
// app can show the login screen without every page handling 401s.
export const UNAUTHENTICATED_EVENT = "iroha:unauthenticated";

// How long one request may stay unanswered before the client stops waiting.
// The server gives every request a two-minute write budget
// (apps/iroha-server/cmd/iroha-server/main.go `WriteTimeout: 2 * time.Minute`),
// so a response that has not arrived by then cannot arrive at all; waiting
// longer only leaves the caller's loading state stuck (iroha#285).
export const REQUEST_TIMEOUT_MS = 120_000;
export const REQUEST_TIMEOUT_CODE = "request_timeout";
// One aborted request. A caller's own signal wins over the default timeout, so
// unmounting a route still cancels its request; the timeout is what stops a
// request that would otherwise never settle.
function requestSignal(
  callerSignal: AbortSignal | null | undefined,
  onTimeout: () => void,
): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    onTimeout();
    controller.abort(
      new DOMException(
        `timed out after ${REQUEST_TIMEOUT_MS}ms`,
        "TimeoutError",
      ),
    );
  }, REQUEST_TIMEOUT_MS);
  return {
    signal: callerSignal
      ? AbortSignal.any([callerSignal, controller.signal])
      : controller.signal,
    clear: () => clearTimeout(timer),
  };
}

function timeoutError(path: string): ApiError {
  return new ApiError(
    0,
    REQUEST_TIMEOUT_CODE,
    `request timed out after ${REQUEST_TIMEOUT_MS / 1000}s (${path})`,
    "",
  );
}

// Reads the response body, giving up when the request's signal aborts. A real
// `fetch` ties the body stream to the signal, but a body that simply never
// completes must not hang the caller, so the read is raced against the abort
// instead of trusted to it (iroha#285).
async function readBody(res: Response, signal: AbortSignal): Promise<unknown> {
  let onAbort = () => {};
  try {
    return await Promise.race([
      res.json(),
      new Promise<never>((_resolve, reject) => {
        onAbort = () => reject(signal.reason);
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
      }),
    ]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

export async function requestJSON<T>(
  path: string,
  init: RequestInit = {},
  fetchFn: typeof fetch = fetch,
): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers: Record<string, string> = {
    accept: "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  if (method !== "GET" && method !== "HEAD" && csrfToken) {
    headers["x-csrf-token"] = csrfToken;
  }
  let timedOut = false;
  const request = requestSignal(init.signal, () => {
    timedOut = true;
  });
  // The budget covers the whole exchange, body included: the headers arriving
  // is not the request finishing, so the timer is cleared only once the body
  // has been read (iroha#285).
  try {
    let res: Response;
    try {
      res = await fetchFn(`${API_BASE}${path}`, {
        ...init,
        signal: request.signal,
        credentials: "same-origin",
        headers,
      });
    } catch (cause) {
      if (timedOut) throw timeoutError(path);
      throw cause;
    }
    if (!res.ok) {
      let body: unknown;
      try {
        body = await readBody(res, request.signal);
      } catch (cause) {
        if (timedOut) throw timeoutError(path);
        body = undefined;
      }
      if (
        body &&
        typeof body === "object" &&
        "code" in body &&
        "message" in body &&
        typeof body.code === "string" &&
        typeof body.message === "string"
      ) {
        if (
          res.status === 401 &&
          body.code === "unauthenticated" &&
          typeof window !== "undefined"
        ) {
          window.dispatchEvent(new CustomEvent(UNAUTHENTICATED_EVENT));
        }
        throw new ApiError(
          res.status,
          body.code,
          body.message,
          "request_id" in body && typeof body.request_id === "string"
            ? body.request_id
            : "",
        );
      }
      throw new Error(
        `request failed: ${res.status} ${res.statusText} (${path})`,
      );
    }
    // 204 and bodiless 2xx responses (e.g. 202 Accepted) carry no JSON.
    if (res.status === 204 || res.headers?.get?.("content-length") === "0") {
      return undefined as T;
    }
    try {
      return (await readBody(res, request.signal)) as T;
    } catch (cause) {
      if (timedOut) throw timeoutError(path);
      throw cause;
    }
  } finally {
    request.clear();
  }
}

export interface RequestOptions {
  fetchFn?: typeof fetch;
  forceRefresh?: boolean;
}

export async function getJSON<T>(
  path: string,
  fetchFnOrOptions: typeof fetch | RequestOptions = fetch,
) {
  let fetchFn = fetch;
  const init: RequestInit = {};
  if (typeof fetchFnOrOptions === "function") {
    fetchFn = fetchFnOrOptions;
  } else if (fetchFnOrOptions) {
    if (fetchFnOrOptions.fetchFn) fetchFn = fetchFnOrOptions.fetchFn;
    if (fetchFnOrOptions.forceRefresh) {
      init.headers = {
        "cache-control": "no-cache",
        pragma: "no-cache",
      };
    }
  }
  return requestJSON<T>(path, init, fetchFn);
}

export async function mutateJSON<T>(
  path: string,
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  body: unknown | undefined,
  fetchFn: typeof fetch = fetch,
): Promise<T> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { "content-type": "application/json" };
    init.body = JSON.stringify(body);
  }
  return requestJSON<T>(path, init, fetchFn);
}

export function putJSON<T>(
  path: string,
  body: unknown,
  fetchFn: typeof fetch = fetch,
): Promise<T> {
  return mutateJSON<T>(path, "PUT", body, fetchFn);
}

export function deleteJSON(
  path: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  return mutateJSON<void>(path, "DELETE", undefined, fetchFn);
}
