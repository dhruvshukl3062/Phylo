/**
 * Shared plumbing for the Phylo MCP tools: identity, labels and error mapping.
 */

import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import type {
  Component,
  Engineer,
  ProjectState,
  TestRun,
  VerificationTest,
} from "../../src/types";
import {
  PhyloApiClient,
  PhyloApiError,
  ROUTE_NOT_IMPLEMENTED,
  STATE_VERSION_CONFLICT,
} from "../apiClient";
import type { PhyloMcpConfig } from "../config";
import { errorResult } from "../glance";
import type { ResolutionProblem } from "./resolve";

export interface ToolContext {
  client: PhyloApiClient;
  config: PhyloMcpConfig;
}

/** A failure the voice agent should report or act on, rather than a crash. */
export class ToolFailure extends Error {
  readonly code: string;
  readonly nextStep?: string;
  readonly details?: Record<string, unknown>;

  constructor(code: string, message: string, nextStep?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ToolFailure";
    this.code = code;
    this.nextStep = nextStep;
    this.details = details;
  }
}

/** Backend is up but cannot serve Phylo yet: route missing, engine placeholder, store unseeded. */
const NOT_READY_CODES = new Set([
  ROUTE_NOT_IMPLEMENTED,
  "BACKEND_UNREACHABLE",
  "ENGINE_NOT_IMPLEMENTED",
  "STORE_NOT_CONFIGURED",
  "PROJECT_NOT_SEEDED",
]);

/** Backend identity codes from src/lib/api.ts: the configured token and engineer ID disagree. */
const IDENTITY_CODES = new Set([
  "UNAUTHENTICATED",
  "INVALID_CREDENTIALS",
  "ENGINEER_MISMATCH",
  "UNKNOWN_ENGINEER",
]);

function nextStepFor(error: PhyloApiError): string {
  if (error.code === STATE_VERSION_CONFLICT) {
    return "Tell the engineer the project changed during the command and ask whether to repeat it. Do not retry automatically.";
  }
  if (NOT_READY_CODES.has(error.code)) {
    return (
      "Tell the engineer Phylo is not reachable right now, so nothing was recorded and they should " +
      "keep a note of the change. Do not claim it was saved."
    );
  }
  if (IDENTITY_CODES.has(error.code)) {
    return (
      "This is an integration setup problem, not something the engineer said. Tell them Phylo could not " +
      "verify who is speaking: PHYLO_ENGINEER_ID and PHYLO_API_TOKEN must belong to the same engineer on " +
      "the project roster. Nothing was recorded."
    );
  }
  return "Tell the engineer the Phylo backend rejected the request, and report the code verbatim.";
}

/**
 * Wraps a tool handler so every failure becomes a structured tool result.
 * An unhandled throw would reach the voice agent as an opaque transport error.
 */
export function handler<Args>(
  fn: (args: Args) => Promise<CallToolResult>,
): (args: Args) => Promise<CallToolResult> {
  return async (args: Args) => {
    try {
      return await fn(args);
    } catch (error) {
      if (error instanceof ToolFailure) {
        return errorResult({
          code: error.code,
          message: error.message,
          nextStep: error.nextStep,
          details: error.details,
        });
      }
      if (error instanceof PhyloApiError) {
        return errorResult({
          code: error.code,
          message: error.message,
          nextStep: nextStepFor(error),
          details: error.status === undefined ? undefined : { httpStatus: error.status },
        });
      }
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[phylo-mcp] unexpected tool failure: ${message}`);
      return errorResult({
        code: "UNEXPECTED_ERROR",
        message,
        nextStep: "Report the failure to the engineer. Do not claim the change was recorded.",
      });
    }
  };
}

/**
 * The engineer every write is attributed to. Identity comes from configuration,
 * never from a tool argument, so the voice model cannot choose an author.
 */
export function requireEngineer(state: ProjectState, config: PhyloMcpConfig): Engineer {
  const match = state.engineers.find((engineer) => engineer.id === config.engineerId);
  if (match) return match;

  return {
    id: config.engineerId,
    name: config.engineerName ?? config.engineerId,
    role: "unknown",
  };
}

/** Fails loudly when the configured identity is not on the project roster. */
export function assertKnownEngineer(state: ProjectState, config: PhyloMcpConfig): Engineer {
  const match = state.engineers.find((engineer) => engineer.id === config.engineerId);
  if (match) return match;
  throw new ToolFailure(
    "ENGINEER_NOT_ON_PROJECT",
    `Configured PHYLO_ENGINEER_ID "${config.engineerId}" is not on the Phylo project roster, so this ` +
      `change cannot be attributed to a known engineer.`,
    "Ask the engineer to correct PHYLO_ENGINEER_ID in the integration setup. Do not record the change under another identity.",
    { knownEngineers: state.engineers.map((engineer) => ({ id: engineer.id, name: engineer.name })) },
  );
}

export function componentById(state: ProjectState): Map<string, Component> {
  return new Map(state.components.map((component) => [component.id, component]));
}

export function testById(state: ProjectState): Map<string, VerificationTest> {
  return new Map(state.tests.map((test) => [test.id, test]));
}

/** Human label for any node ID in the shared component/test namespace. */
export function labelFor(state: ProjectState, id: string): string {
  return (
    state.components.find((component) => component.id === id)?.name ??
    state.tests.find((test) => test.id === id)?.name ??
    id
  );
}

export function labelsFor(state: ProjectState, ids: readonly string[]): string[] {
  return ids.map((id) => labelFor(state, id));
}

export function runningRuns(state: ProjectState): TestRun[] {
  return state.testRuns.filter((run) => run.status === "running");
}

/**
 * The result returned when a spoken component or test name cannot be pinned to
 * exactly one record. No API call has been made at this point.
 */
export function clarificationFailure(problems: ResolutionProblem[]): ToolFailure {
  const ambiguous = problems.filter((problem) => problem.status === "ambiguous");
  const missing = problems.filter((problem) => problem.status === "not_found");

  const parts: string[] = [];
  for (const problem of ambiguous) {
    parts.push(
      `"${problem.query}" matches ${problem.candidates.length}: ${problem.candidates
        .map((candidate) => candidate.name)
        .join(", ")}`,
    );
  }
  for (const problem of missing) {
    parts.push(
      problem.candidates.length > 0
        ? `"${problem.query}" matches nothing; closest: ${problem.candidates
            .map((candidate) => candidate.name)
            .join(", ")}`
        : `"${problem.query}" matches nothing in this project`,
    );
  }

  return new ToolFailure(
    ambiguous.length > 0 ? "AMBIGUOUS_COMPONENT" : "COMPONENT_NOT_FOUND",
    `Nothing was recorded. ${parts.join("; ")}.`,
    "Ask the engineer which one they mean, using the listed names, then call the tool again with that name. Never guess an ID.",
    { problems },
  );
}
