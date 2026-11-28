import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { StartTestRequest } from "../../src/types";
import { isStateVersionConflict } from "../apiClient";
import { glanceResult, jsonResult, statValue, truncate } from "../glance";
import {
  ToolFailure,
  type ToolContext,
  assertKnownEngineer,
  clarificationFailure,
  handler,
  labelFor,
} from "./context";
import { resolveByName, toProblem } from "./resolve";

const DESCRIPTION =
  "Start a verification test run and snapshot the component versions it depends on, so Phylo can detect " +
  'later hardware changes that invalidate the result. Use when the engineer says they are beginning a ' +
  'test — "start drivetrain calibration", "I am running the arm repeatability test now". This records ' +
  "real state. Do not use it to ask what tests exist (get_pending_tests) or to report an outcome " +
  "(complete_test). The run is attributed to the configured engineer.";

export function registerStartTest(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "start_test",
    {
      title: "Start verification test",
      description: DESCRIPTION,
      inputSchema: {
        test: z
          .string()
          .describe(
            'Spoken verification test name or exact ID, such as "drivetrain calibration". Never invent an ID.',
          ),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    handler(async ({ test }: { test: string }) => {
      const state = await context.client.getState();
      const engineer = assertKnownEngineer(state, context.config);

      const resolution = resolveByName(state.tests, test, (item) => item.description);
      if (resolution.status !== "resolved") throw clarificationFailure([toProblem(test, resolution)]);
      const target = resolution.match;

      const alreadyRunning = state.testRuns.filter(
        (run) => run.testId === target.id && run.status === "running",
      );
      const mine = alreadyRunning.find((run) => run.engineerId === engineer.id);
      if (mine) {
        throw new ToolFailure(
          "TEST_ALREADY_RUNNING",
          `${target.name} is already running under your name (run ${mine.id}, started ${mine.startedAt}). Nothing was recorded.`,
          "Ask the engineer whether they meant to report the outcome instead, and use complete_test if so.",
          { runId: mine.id, testId: target.id },
        );
      }

      const request: StartTestRequest = {
        action: "start",
        testId: target.id,
        engineerId: engineer.id,
        expectedStateVersion: state.stateVersion,
      };

      let response;
      try {
        response = await context.client.startTest(request);
      } catch (error) {
        if (!isStateVersionConflict(error)) throw error;
        const fresh = await context.client.getState().catch(() => null);
        throw new ToolFailure(
          "STATE_VERSION_CONFLICT",
          `The test was not started. The project changed while that was being reported ` +
            `(expected state version ${state.stateVersion}, now ${fresh?.stateVersion ?? "unknown"}).`,
          "Tell the engineer the project moved underneath them and ask whether to start the test now. Do not retry without an answer.",
          { expectedStateVersion: state.stateVersion, currentStateVersion: fresh?.stateVersion ?? null },
        );
      }

      const { state: nextState, run } = response;
      const snapshot = Object.entries(run.componentVersions).map(([componentId, version]) => ({
        componentId,
        componentName: labelFor(nextState, componentId),
        version,
      }));

      return jsonResult({
        ok: true,
        runId: run.id,
        testId: run.testId,
        testName: target.name,
        status: run.status,
        startedAt: run.startedAt,
        stateVersion: nextState.stateVersion,
        attributedTo: { id: engineer.id, name: engineer.name },
        statusBeforeStart: target.status,
        estimatedMinutes: target.durationMinutes,
        snapshotComponentVersions: snapshot,
        concurrentRunsByOthers: alreadyRunning
          .filter((other) => other.engineerId !== engineer.id)
          .map((other) => ({ runId: other.id, engineerId: other.engineerId })),
        ...glanceResult([
          {
            type: "header",
            title: truncate(target.name, 48),
            icon: "play_circle",
            trailing: statValue(`~${target.durationMinutes}m`),
          },
          {
            type: "keyValue",
            pairs: [
              ["Engineer", truncate(engineer.name, 40)],
              ["Snapshot", `${snapshot.length} components`],
              ["Run", run.id],
            ],
          },
        ]),
      });
    }),
  );
}
