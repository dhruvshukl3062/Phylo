"use client";

import type {
  ApiError,
  CommitRequest,
  CommitResponse,
  CompleteTestRequest,
  ComponentChange,
  ProjectState,
  SimulationResult,
  StartTestRequest,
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
}

// Contract placeholder. The backend branch will connect these operations to the API.
async function unimplemented(): Promise<never> {
  throw new Error("Phylo useProjectState contract placeholder");
}

export function useProjectState(): UseProjectStateResult {
  return {
    state: null,
    loading: false,
    error: null,
    refresh: unimplemented,
    commitChanges: unimplemented,
    simulateChanges: unimplemented,
    startTest: unimplemented,
    completeTest: unimplemented,
  };
}
