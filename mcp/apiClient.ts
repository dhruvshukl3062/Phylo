/**
 * HTTP client for the Phylo backend.
 *
 * Routes and payloads follow docs/API.md exactly. This client performs no
 * retries: a STATE_VERSION_CONFLICT means another engineer changed the project
 * while this command was being spoken, and the engineer must be told rather
 * than have the write replayed against a state they never heard.
 */

import type {
  ApiError,
  CommitRequest,
  CommitResponse,
  CompleteTestRequest,
  ComponentChange,
  ProjectState,
  SimulateRequest,
  SimulationResponse,
  SimulationResult,
  StartTestRequest,
  StateResponse,
  TestRequest,
  TestResponse,
} from "../src/types";
import type { PhyloMcpConfig } from "./config";

export const STATE_VERSION_CONFLICT = "STATE_VERSION_CONFLICT";
export const ROUTE_NOT_IMPLEMENTED = "ROUTE_NOT_IMPLEMENTED";

export class PhyloApiError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(message: string, code: string, status?: number) {
    super(message);
    this.name = "PhyloApiError";
    this.code = code;
    this.status = status;
  }
}

export function isStateVersionConflict(error: unknown): error is PhyloApiError {
  return error instanceof PhyloApiError && error.code === STATE_VERSION_CONFLICT;
}

function asApiError(payload: unknown): ApiError | undefined {
  if (typeof payload !== "object" || payload === null) return undefined;
  const candidate = payload as Partial<ApiError>;
  if (typeof candidate.error !== "string" || typeof candidate.code !== "string") return undefined;
  return { error: candidate.error, code: candidate.code };
}

function assertProjectState(payload: unknown, route: string): ProjectState {
  const state = (payload as Partial<StateResponse> | undefined)?.state;
  if (
    typeof state !== "object" ||
    state === null ||
    typeof state.stateVersion !== "number" ||
    !Array.isArray(state.components)
  ) {
    throw new PhyloApiError(
      `${route} did not return a ProjectState in { state }. The backend route may not be implemented yet.`,
      "INVALID_RESPONSE",
    );
  }
  return state as ProjectState;
}

export class PhyloApiClient {
  constructor(private readonly config: PhyloMcpConfig) {}

  get baseUrl(): string {
    return this.config.baseUrl;
  }

  async getState(): Promise<ProjectState> {
    const payload = await this.request<StateResponse>("GET", "/api/state");
    return assertProjectState(payload, "GET /api/state");
  }

  async createCommit(request: CommitRequest): Promise<CommitResponse> {
    const payload = await this.request<CommitResponse>("POST", "/api/commits", request);
    assertProjectState(payload, "POST /api/commits");
    if (typeof payload?.commit?.id !== "string") {
      throw new PhyloApiError(
        "POST /api/commits did not return the created commit.",
        "INVALID_RESPONSE",
      );
    }
    return payload;
  }

  async simulate(changes: readonly ComponentChange[]): Promise<SimulationResult> {
    const body: SimulateRequest = { changes: [...changes] };
    const payload = await this.request<SimulationResponse>("POST", "/api/simulate", body);
    const simulation = payload?.simulation;
    if (
      typeof simulation !== "object" ||
      simulation === null ||
      !Array.isArray(simulation.affectedTestIds)
    ) {
      throw new PhyloApiError(
        "POST /api/simulate did not return a SimulationResult in { simulation }.",
        "INVALID_RESPONSE",
      );
    }
    return simulation;
  }

  async startTest(request: StartTestRequest): Promise<TestResponse> {
    return this.postTest(request);
  }

  async completeTest(request: CompleteTestRequest): Promise<TestResponse> {
    return this.postTest(request);
  }

  private async postTest(request: TestRequest): Promise<TestResponse> {
    const payload = await this.request<TestResponse>("POST", "/api/tests", request);
    assertProjectState(payload, "POST /api/tests");
    if (typeof payload?.run?.id !== "string") {
      throw new PhyloApiError("POST /api/tests did not return the test run.", "INVALID_RESPONSE");
    }
    return payload;
  }

  private async request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const url = `${this.config.baseUrl}${path}`;
    const headers: Record<string, string> = { accept: "application/json" };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.config.apiToken) headers.authorization = `Bearer ${this.config.apiToken}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.config.requestTimeoutMs),
      });
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new PhyloApiError(
        `Phylo backend unreachable at ${url} (${reason}). Start the Next.js app with "npm run dev" ` +
          `or set PHYLO_API_BASE_URL to the running backend.`,
        "BACKEND_UNREACHABLE",
      );
    }

    const text = await response.text();
    let payload: unknown;
    if (text.length > 0) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = undefined;
      }
    }

    if (!response.ok) {
      const apiError = asApiError(payload);
      if (apiError) {
        throw new PhyloApiError(apiError.error, apiError.code, response.status);
      }
      // A 404 without an ApiError body is the backend route itself missing, not a
      // Phylo-level error: the API branch has not landed, or the URL is wrong.
      if (response.status === 404) {
        throw new PhyloApiError(
          `${method} ${path} does not exist at ${this.config.baseUrl}. The Phylo backend route is not ` +
            `implemented yet, or PHYLO_API_BASE_URL points at the wrong app.`,
          "ROUTE_NOT_IMPLEMENTED",
          404,
        );
      }
      throw new PhyloApiError(
        `${method} ${path} failed with HTTP ${response.status}.`,
        `HTTP_${response.status}`,
        response.status,
      );
    }

    if (payload === undefined) {
      throw new PhyloApiError(
        `${method} ${path} returned a non-JSON body (HTTP ${response.status}).`,
        "INVALID_RESPONSE",
        response.status,
      );
    }

    return payload as T;
  }
}
