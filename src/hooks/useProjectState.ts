"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ApiError,
  CommitRequest,
  CommitResponse,
  CompleteTestRequest,
  ComponentChange,
  DismissDraftRequest,
  DismissDraftResponse,
  ProjectState,
  SimulationResponse,
  SimulationResult,
  StartTestRequest,
  StateResponse,
  TestResponse,
} from "../types";

export interface UseProjectStateResult {
  state: ProjectState | null;
  loading: boolean;
  error: ApiError | null;
  refresh(): Promise<ProjectState>;
  commitChanges(request: Omit<CommitRequest, "expectedStateVersion">): Promise<CommitResponse>;
  simulateChanges(changes: ComponentChange[]): Promise<SimulationResult>;
  startTest(request: Omit<StartTestRequest, "action" | "expectedStateVersion">): Promise<TestResponse>;
  completeTest(request: Omit<CompleteTestRequest, "action" | "expectedStateVersion">): Promise<TestResponse>;
  /** Dismiss a pending telemetry draft. Absent for local projects, which receive no telemetry. */
  dismissDraft?(request: Omit<DismissDraftRequest, "action" | "expectedStateVersion">): Promise<DismissDraftResponse>;
}

/** Rejection value of every hook operation. `status` is the HTTP status (0 = network failure). */
export class ApiRequestError extends Error implements ApiError {
  constructor(
    public error: string,
    public code: string,
    public status: number,
  ) {
    super(error);
  }
}

const POLL_MS = 1500;
// ponytail: polling only. Add Supabase Realtime later if 1.5s latency is too slow for the demo.

async function request<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      cache: "no-store",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiRequestError("Network error: could not reach the Phylo API.", "NETWORK_ERROR", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiRequestError(data?.error ?? res.statusText, data?.code ?? `HTTP_${res.status}`, res.status);
  }
  return data as T;
}

const toApiError = (e: unknown): ApiError =>
  e instanceof ApiRequestError ? { error: e.error, code: e.code } : { error: String(e), code: "UNKNOWN_ERROR" };

export function useProjectState(): UseProjectStateResult {
  const [state, setState] = useState<ProjectState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const stateRef = useRef<ProjectState | null>(null);
  const inFlight = useRef<Promise<ProjectState> | null>(null);
  const pollErrored = useRef(false);

  // Never let an older snapshot (e.g. a slow poll) replace a newer one.
  const accept = useCallback((next: ProjectState): ProjectState => {
    const current = stateRef.current;
    if (current && next.stateVersion < current.stateVersion) return current;
    stateRef.current = next;
    setState(next);
    return next;
  }, []);

  // One GET at a time; concurrent callers share it.
  const fetchState = useCallback((): Promise<ProjectState> => {
    inFlight.current ??= request<StateResponse>("/api/state")
      .then((r) => accept(r.state))
      .finally(() => {
        inFlight.current = null;
      });
    return inFlight.current;
  }, [accept]);

  const run = useCallback(async <T,>(op: () => Promise<T>): Promise<T> => {
    try {
      const result = await op();
      pollErrored.current = false;
      setError(null);
      return result;
    } catch (e) {
      setError(toApiError(e));
      throw e;
    }
  }, []);

  const refresh = useCallback(() => {
    setLoading(true);
    return run(fetchState).finally(() => setLoading(false));
  }, [fetchState, run]);

  const mutate = useCallback(
    <T extends StateResponse>(path: string, body: object): Promise<T> =>
      run(async () => {
        const current = stateRef.current;
        if (!current) throw new ApiRequestError("Project state has not loaded yet.", "STATE_NOT_LOADED", 0);
        try {
          const res = await request<T>(path, { ...body, expectedStateVersion: current.stateVersion });
          accept(res.state);
          return res;
        } catch (e) {
          // Someone else changed state: pull the latest so the UI (and a retry) uses it.
          if (e instanceof ApiRequestError && e.status === 409) void fetchState().catch(() => {});
          throw e;
        }
      }),
    [accept, fetchState, run],
  );

  const commitChanges = useCallback(
    (req: Omit<CommitRequest, "expectedStateVersion">) => mutate<CommitResponse>("/api/commits", req),
    [mutate],
  );
  const startTest = useCallback(
    (req: Omit<StartTestRequest, "action" | "expectedStateVersion">) =>
      mutate<TestResponse>("/api/tests", { ...req, action: "start" }),
    [mutate],
  );
  const completeTest = useCallback(
    (req: Omit<CompleteTestRequest, "action" | "expectedStateVersion">) =>
      mutate<TestResponse>("/api/tests", { ...req, action: "complete" }),
    [mutate],
  );
  const dismissDraft = useCallback(
    (req: Omit<DismissDraftRequest, "action" | "expectedStateVersion">) =>
      mutate<DismissDraftResponse>("/api/drafts", { ...req, action: "dismiss" }),
    [mutate],
  );
  const simulateChanges = useCallback(
    (changes: ComponentChange[]) =>
      run(() => request<SimulationResponse>("/api/simulate", { changes }).then((r) => r.simulation)),
    [run],
  );

  useEffect(() => {
    refresh().catch(() => {});
    const timer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      fetchState().then(
        () => {
          // Clear only errors caused by polling; keep a failed mutation's error visible.
          if (pollErrored.current) {
            pollErrored.current = false;
            setError(null);
          }
        },
        (e) => {
          pollErrored.current = true;
          setError(toApiError(e));
        },
      );
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [refresh, fetchState]);

  return { state, loading, error, refresh, commitChanges, simulateChanges, startTest, completeTest, dismissDraft };
}
