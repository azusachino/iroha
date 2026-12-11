import type {
  ConnectionAction,
  ConnectionList,
  MatchingDecision,
  MatchingDecisionInput,
} from "@iroha/shared/domain/connections";

import { getJSON, mutateJSON } from "./http";

export function getConnections(
  fetchFn: typeof fetch = fetch,
): Promise<ConnectionList> {
  return getJSON<ConnectionList>("/api/v1/connections", fetchFn);
}

export function executeConnectionAction(
  action: ConnectionAction,
  fetchFn: typeof fetch = fetch,
): Promise<unknown> {
  return mutateJSON(action.path, action.method, action.body, fetchFn);
}

export function recordMatchingDecision(
  input: MatchingDecisionInput,
  fetchFn: typeof fetch = fetch,
): Promise<MatchingDecision> {
  return mutateJSON<MatchingDecision>(
    "/api/v1/media/matching-decisions",
    "POST",
    input,
    fetchFn,
  );
}
