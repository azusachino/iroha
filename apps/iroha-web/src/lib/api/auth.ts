import { deleteJSON, getJSON, mutateJSON } from "./http";

export interface AuthSession {
  setup_required: boolean;
  authenticated: boolean;
  username?: string;
  display_name?: string;
  passkeys_enabled?: boolean;
  csrf_token?: string;
}

export function updateAccount(
  displayName: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ username: string; display_name: string }> {
  return mutateJSON(
    "/api/v1/account",
    "PATCH",
    { display_name: displayName },
    fetchFn,
  );
}

export function getAuthSession(
  fetchFn: typeof fetch = fetch,
): Promise<AuthSession> {
  return getJSON<AuthSession>("/api/v1/auth/session", fetchFn);
}

export function setupOwner(
  username: string,
  password: string,
  fetchFn: typeof fetch = fetch,
): Promise<AuthSession> {
  return mutateJSON<AuthSession>(
    "/api/v1/auth/setup",
    "POST",
    { username, password },
    fetchFn,
  );
}

export function login(
  username: string,
  password: string,
  fetchFn: typeof fetch = fetch,
): Promise<AuthSession> {
  return mutateJSON<AuthSession>(
    "/api/v1/auth/login",
    "POST",
    { username, password },
    fetchFn,
  );
}

export function logout(fetchFn: typeof fetch = fetch): Promise<void> {
  return mutateJSON<void>("/api/v1/auth/logout", "POST", undefined, fetchFn);
}

export interface IntakeCredential {
  id: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export async function listIntakeCredentials(
  fetchFn: typeof fetch = fetch,
): Promise<IntakeCredential[]> {
  const page = await getJSON<{ items: IntakeCredential[] }>(
    "/api/v1/admin/intake-credentials",
    fetchFn,
  );
  return page.items;
}

export function issueIntakeCredential(
  name: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ credential: IntakeCredential; token: string }> {
  return mutateJSON(
    "/api/v1/admin/intake-credentials",
    "POST",
    { name },
    fetchFn,
  );
}

export function revokeIntakeCredential(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  return deleteJSON(
    `/api/v1/admin/intake-credentials/${encodeURIComponent(id)}`,
    fetchFn,
  );
}

export interface Passkey {
  id: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
}

// WebAuthn options as the server sends them; `publicKey` goes straight to
// PublicKeyCredential.parse*OptionsFromJSON.
export interface PasskeyOptions<T> {
  publicKey: T;
}

export function reauthenticate(
  password: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  return mutateJSON("/api/v1/account/reauth", "POST", { password }, fetchFn);
}

export async function listPasskeys(
  fetchFn: typeof fetch = fetch,
): Promise<Passkey[]> {
  const page = await getJSON<{ items: Passkey[] }>(
    "/api/v1/account/passkeys",
    fetchFn,
  );
  return page.items;
}

export function beginPasskeyRegistration(
  fetchFn: typeof fetch = fetch,
): Promise<PasskeyOptions<PublicKeyCredentialCreationOptionsJSON>> {
  return mutateJSON(
    "/api/v1/account/passkeys/register/begin",
    "POST",
    undefined,
    fetchFn,
  );
}

export function finishPasskeyRegistration(
  name: string,
  credential: unknown,
  fetchFn: typeof fetch = fetch,
): Promise<Passkey> {
  return mutateJSON(
    `/api/v1/account/passkeys/register/finish?name=${encodeURIComponent(name)}`,
    "POST",
    credential,
    fetchFn,
  );
}

export function renamePasskey(
  id: string,
  name: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  return mutateJSON(
    `/api/v1/account/passkeys/${encodeURIComponent(id)}`,
    "PATCH",
    { name },
    fetchFn,
  );
}

export function deletePasskey(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  return deleteJSON(
    `/api/v1/account/passkeys/${encodeURIComponent(id)}`,
    fetchFn,
  );
}

export function beginPasskeyLogin(
  fetchFn: typeof fetch = fetch,
): Promise<PasskeyOptions<PublicKeyCredentialRequestOptionsJSON>> {
  return mutateJSON("/api/v1/auth/passkey/begin", "POST", undefined, fetchFn);
}

export function finishPasskeyLogin(
  credential: unknown,
  fetchFn: typeof fetch = fetch,
): Promise<AuthSession> {
  return mutateJSON("/api/v1/auth/passkey/finish", "POST", credential, fetchFn);
}
