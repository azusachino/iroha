/** Reusable, deliberately small HTTP client for Iroha's private API. */

import { type Fetcher, login, ownerGetter } from "../iroha_auth.ts";

export const DEFAULT_API_BASE = "http://127.0.0.1:8080";
export const DEFAULT_TIMEOUT_S = 30;
export const API_BASE_ENV = "IROHA_API_BASE";
export const TIMEZONE_ENV = "IROHA_TIMEZONE";

/** An expected user-facing CLI failure. */
export class CliError extends Error {}

/** A non-2xx response from the Iroha API. */
export class ApiError extends CliError {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly apiMessage: string,
    readonly requestId = "",
  ) {
    super(`${code}: ${apiMessage}${requestId ? ` (request_id=${requestId})` : ""}`);
  }
}

/** A failure before an API response was received. */
export class TransportError extends CliError {}

export function apiBaseFromEnvironment(env: Record<string, string | undefined> = process.env): string {
  return (env[API_BASE_ENV] ?? DEFAULT_API_BASE).replace(/\/$/, "");
}

function apiError(status: number, body: Uint8Array): ApiError {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return new ApiError(status, "http_error", `Iroha returned HTTP ${status}`);
  }
  if (typeof value !== "object" || value === null) {
    return new ApiError(status, "http_error", `Iroha returned HTTP ${status}`);
  }
  const record = value as Record<string, unknown>;
  return new ApiError(
    status,
    String(record.code ?? "http_error"),
    String(record.message ?? `Iroha returned HTTP ${status}`),
    String(record.request_id ?? ""),
  );
}

export interface ClientOptions {
  baseUrl?: string;
  timeoutS?: number;
  /** Carries the owner session; defaults to a plain fetch. */
  get?: (url: string, timeoutMs?: number) => Promise<Response>;
  fetcher?: Fetcher;
}

export class IrohaClient {
  readonly baseUrl: string;
  readonly timeoutS: number;
  readonly get: (url: string, timeoutMs?: number) => Promise<Response>;
  readonly fetcher: Fetcher;

  constructor(options: ClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? apiBaseFromEnvironment()).replace(/\/$/, "");
    this.timeoutS = options.timeoutS ?? DEFAULT_TIMEOUT_S;
    this.fetcher = options.fetcher ?? fetch;
    this.get = options.get ?? ((url, timeoutMs) => this.request(url, "GET", undefined, timeoutMs));
  }

  private async request(
    url: string,
    method: string,
    body?: BodyInit,
    timeoutMs = this.timeoutS * 1000,
  ): Promise<Response> {
    try {
      return await this.fetcher(url, {
        method,
        body,
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new TransportError(`Iroha API request failed: ${(error as Error).message}`);
    }
  }

  async requestWithStatus(
    method: string,
    path: string,
    body?: string | Uint8Array,
  ): Promise<[number, Uint8Array]> {
    if (!path.startsWith("/")) {
      throw new CliError(`API path must start with '/': ${path}`);
    }
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const response = await this.request(
      this.baseUrl + path,
      method,
      body === undefined ? undefined : body instanceof Uint8Array ? new Blob([body]) : body,
    );
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (response.status < 200 || response.status >= 300) {
      throw apiError(response.status, bytes);
    }
    return [response.status, bytes];
  }

  async requestBytes(method: string, path: string, body?: string | Uint8Array): Promise<Uint8Array> {
    return (await this.requestWithStatus(method, path, body))[1];
  }

  async uploadFile(filePath: string, sourceKind: string): Promise<Uint8Array> {
    const file = Bun.file(filePath);
    if (!(await file.exists())) {
      throw new CliError(`cannot read import file ${filePath}: no such file`);
    }
    const form = new FormData();
    form.set("file", new Blob([await file.arrayBuffer()], { type: file.type }), filePath.split("/").pop());
    form.set("source_kind", sourceKind);
    form.set("uploaded_via", "cli");
    const response = await this.request(this.baseUrl + "/api/v1/raw-files/", "POST", form);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (response.status < 200 || response.status >= 300) {
      throw apiError(response.status, bytes);
    }
    return bytes;
  }
}

/** Return a client carrying the owner session from IROHA_USERNAME/PASSWORD. */
export async function loggedInClient(apiBase?: string): Promise<IrohaClient> {
  const base = (apiBase ?? apiBaseFromEnvironment()).replace(/\/$/, "");
  let get;
  try {
    get = ownerGetter(await login(base));
  } catch (error) {
    throw new CliError(`cannot log in to Iroha: ${(error as Error).message}`);
  }
  return new IrohaClient({ baseUrl: base, get });
}

/** Read JSON bytes from a file or stdin, preserving the original bytes. */
export async function readJsonInput(inputPath: string): Promise<Uint8Array> {
  let data: Uint8Array;
  if (inputPath === "-") {
    data = new Uint8Array(await Bun.stdin.arrayBuffer());
  } else {
    const file = Bun.file(inputPath);
    if (!(await file.exists())) {
      throw new CliError(`cannot read JSON input ${inputPath}: no such file`);
    }
    data = new Uint8Array(await file.arrayBuffer());
  }
  const text = new TextDecoder().decode(data);
  if (!text.trim()) {
    throw new CliError(`JSON input ${inputPath} is empty`);
  }
  try {
    JSON.parse(text);
  } catch (error) {
    throw new CliError(`JSON input ${inputPath} is invalid: ${(error as Error).message}`);
  }
  return data;
}

export function jsonValue(data: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(data));
  } catch (error) {
    throw new CliError(`Iroha returned invalid JSON: ${(error as Error).message}`);
  }
}

/** Write API response bytes without parsing or reshaping JSON. */
export async function writeResponse(data: Uint8Array): Promise<void> {
  await Bun.write(Bun.stdout, data);
  if (data.at(-1) !== 0x0a) {
    await Bun.write(Bun.stdout, new Uint8Array([0x0a]));
  }
}

function sha256(data: Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(data).digest("hex");
}

/** Add and persist the stable source identity required by expense create. */
export async function prepareExpenseCreateInput(
  inputPath: string,
  sourceRef?: string,
): Promise<string> {
  const original = await readJsonInput(inputPath);
  const text = new TextDecoder().decode(original);
  const value = JSON.parse(text) as Record<string, unknown>;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new CliError(`JSON input ${inputPath} must contain an object`);
  }

  let source: Record<string, unknown>;
  const existing = value.source;
  if (typeof existing === "object" && existing !== null && !Array.isArray(existing)) {
    source = { ...(existing as Record<string, unknown>) };
  } else if (existing === null || existing === undefined) {
    source = { kind: "cli" };
  } else {
    // Leave malformed source values for the canonical API to reject.
    return text;
  }
  source.kind ??= "cli";
  if (sourceRef) {
    source.ref = sourceRef;
  } else if (!source.ref) {
    source.ref = sha256(original);
  }
  value.source = source;
  const updated = `${JSON.stringify(value, null, 2)}\n`;
  if (inputPath !== "-") {
    try {
      await Bun.write(inputPath, updated);
    } catch (error) {
      throw new CliError(`cannot update JSON input ${inputPath}: ${(error as Error).message}`);
    }
  }
  return updated;
}
