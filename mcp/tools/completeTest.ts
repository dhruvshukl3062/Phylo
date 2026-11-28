import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { CompleteTestRequest, TestResult, TestRun } from "../../src/types";
import { isStateVersionConflict } from "../apiClient";
import { MAX_GLANCE_ROWS, glanceResult, jsonResult, statValue, truncate } from "../glance";
import {
  ToolFailure,
  type ToolContext,
  assertKnownEngineer,
  clarificationFailure,
  handler,
  labelFor,
  labelsFor,
} from "./context";
import { resolveByName, toProblem } from "./resolve";

const DESCRIPTION =
  "Report the outcome of a verification test the engineer started, and let Phylo check whether any " +
  'component it depends on changed mid-run. Use when the engineer reports a result — "the drivetrain ' +
  'calibration passed", "arm repeatability failed", "that test is done, it passed". Resolve the run from ' +
  "the test name; only pass run_id if the engineer gave one or an earlier tool returned one. Phylo may " +
  "answer that the run CONFLICTS: the result is kept but is not valid for the current hardware " +
  "configuration, and you must tell the engineer that rather than report a clean pass.";

export function registerCompleteTest(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "complete_test",
    {
      title: "Complete verification test",
      description: DESCRIPTION,
      inputSchema: {
        result: z
          .enum(["passed", "failed"])
          .describe("The outcome the engineer reported. Never assume a pass if they did not say so."),
        test: z
          .string()
          .optional()
          .describe(
            'Spoken verification test name, such as "drivetrain calibration". Omit only when run_id is given.',
          ),
        run_id: z
          .string()
          .optional()
          .describe("Exact run ID, when the engineer or a previous tool result supplied one."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    handler(
      async ({ result, test, run_id }: { result: TestResult; test?: string; run_id?: string }) => {
        const state = await context.client.getState();
        const engineer = assertKnownEngineer(state, context.config);

        const running = state.testRuns.filter((run) => run.status === "running");
        let run: TestRun;

        if (run_id !== undefined) {
          const match = state.testRuns.find((candidate) => candidate.id === run_id);
          if (!match) {
            throw new ToolFailure(
              "RUN_NOT_FOUND",
              `No test run with ID "${run_id}" exists. Nothing was recorded.`,
              "Ask the engineer which test they were running and call again with the test name instead of an ID.",
              { runningRuns: running.map((candidate) => candidate.id) },
            );
          }
          if (match.status !== "running") {
            throw new ToolFailure(
              "RUN_NOT_RUNNING",
              `Run ${match.id} for ${labelFor(state, match.testId)} is already ${match.status}. Nothing was recorded.`,
              "Tell the engineer that run was already closed, and ask whether they started a new one.",
            );
          }
          run = match;
        } else if (test !== undefined) {
          const resolution = resolveByName(state.tests, test, (item) => item.description);
          if (resolution.status !== "resolved") throw clarificationFailure([toProblem(test, resolution)]);
          const target = resolution.match;

          const forTest = running.filter((candidate) => candidate.testId === target.id);
          const mine = forTest.filter((candidate) => candidate.engineerId === engineer.id);

          if (mine.length === 1) {
            run = mine[0];
          } else if (mine.length > 1) {
            throw new ToolFailure(
              "AMBIGUOUS_RUN",
              `You have ${mine.length} runs of ${target.name} in progress. Nothing was recorded.`,
              "Read the run IDs and start times to the engineer and ask which run they are reporting.",
              {
                runs: mine.map((candidate) => ({ runId: candidate.id, startedAt: candidate.startedAt })),
              },
            );
          } else if (forTest.length > 0) {
            throw new ToolFailure(
              "RUN_OWNED_BY_ANOTHER_ENGINEER",
              `${target.name} is running under another engineer (${forTest
                .map((candidate) => candidate.engineerId)
                .join(", ")}), not under ${engineer.name}. Nothing was recorded.`,
              "Tell the engineer the run belongs to someone else, so the result cannot be attributed to them. Ask whether they started their own run.",
              { runs: forTest.map((candidate) => ({ runId: candidate.id, engineerId: candidate.engineerId })) },
            );
          } else {
            throw new ToolFailure(
              "NO_RUNNING_TEST",
              `${target.name} is not currently running, so there is no result to record. Nothing was recorded.`,
              "Ask the engineer whether they want to start the test now, and use start_test if so.",
              { testStatus: target.status },
            );
          }
        } else {
          const mine = running.filter((candidate) => candidate.engineerId === engineer.id);
          if (mine.length === 1) {
            run = mine[0];
          } else if (mine.length === 0) {
            throw new ToolFailure(
              "NO_RUNNING_TEST",
              `${engineer.name} has no verification test in progress. Nothing was recorded.`,
              "Ask the engineer which test they mean, then call start_test or complete_test with that name.",
            );
          } else {
            throw new ToolFailure(
              "AMBIGUOUS_RUN",
              `${engineer.name} has ${mine.length} tests in progress. Nothing was recorded.`,
              "Read the test names to the engineer and ask which one they are reporting.",
              {
                runs: mine.map((candidate) => ({
                  runId: candidate.id,
                  testName: labelFor(state, candidate.testId),
                  startedAt: candidate.startedAt,
                })),
              },
            );
          }
        }

        const request: CompleteTestRequest = {
          action: "complete",
          runId: run.id,
          engineerId: engineer.id,
          result,
          expectedStateVersion: state.stateVersion,
        };

        let response;
        try {
          response = await context.client.completeTest(request);
        } catch (error) {
          if (!isStateVersionConflict(error)) throw error;
          const fresh = await context.client.getState().catch(() => null);
          throw new ToolFailure(
            "STATE_VERSION_CONFLICT",
            `The result was not recorded. The project changed while that was being reported ` +
              `(expected state version ${state.stateVersion}, now ${fresh?.stateVersion ?? "unknown"}).`,
            "Tell the engineer the project moved underneath them and ask whether to record the result now. Do not retry without an answer.",
            { expectedStateVersion: state.stateVersion, currentStateVersion: fresh?.stateVersion ?? null },
          );
        }

        const { state: nextState, run: completed } = response;
        const testName = labelFor(nextState, completed.testId);
        const conflicting = labelsFor(nextState, completed.conflictingComponentIds ?? []);
        const isConflict = completed.status === "conflict";
        const currentTestStatus =
          nextState.tests.find((candidate) => candidate.id === completed.testId)?.status ?? null;

        return jsonResult({
          ok: true,
          runId: completed.id,
          testId: completed.testId,
          testName,
          reportedResult: result,
          runStatus: completed.status,
          validForCurrentConfiguration: !isConflict,
          conflictingComponents: conflicting,
          conflictingComponentIds: completed.conflictingComponentIds ?? [],
          testStatusAfter: currentTestStatus,
          completedAt: completed.completedAt ?? null,
          stateVersion: nextState.stateVersion,
          attributedTo: { id: engineer.id, name: engineer.name },
          ...(isConflict
            ? {
                narration:
                  `The ${result} result is kept in the history, but ${conflicting.join(", ")} changed during the ` +
                  `run, so it does not verify the current configuration. ${testName} still needs retesting.`,
              }
            : {}),
          ...glanceResult([
            {
              type: "header",
              title: truncate(testName, 48),
              icon: isConflict
                ? "exclamationmark_triangle"
                : result === "passed"
                  ? "checkmark_circle"
                  : "xmark_circle",
              trailing: statValue(isConflict ? "conflict" : result),
            },
            {
              type: "keyValue",
              pairs: [
                ["Reported", result],
                ["Valid now", isConflict ? "no" : "yes"],
                ["Engineer", truncate(engineer.name, 40)],
              ],
            },
            ...(conflicting.length > 0
              ? [
                  {
                    type: "list",
                    rows: conflicting.slice(0, MAX_GLANCE_ROWS).map((name) => ({
                      title: name,
                      subtitle: "changed during the run",
                    })),
                  },
                ]
              : []),
          ]),
        });
      },
    ),
  );
}
