import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { VerificationStatus } from "../../src/types";
import { MAX_GLANCE_ROWS, glanceResult, jsonResult, statValue } from "../glance";
import { type ToolContext, handler, labelFor, runningRuns } from "./context";

const DESCRIPTION =
  "List verification tests that are not currently valid: stale tests invalidated by component changes, " +
  'failed tests and never-run tests. Use when the user asks "what tests are still outstanding", "what ' +
  'needs retesting", "what did my change break" or "what is left before we can ship". Read-only. ' +
  "Includes the estimated retest minutes so you can tell the engineer how much work is left.";

const STATUSES = ["stale", "failed", "pending", "valid"] as const;

export function registerGetPendingTests(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "get_pending_tests",
    {
      title: "Outstanding tests",
      description: DESCRIPTION,
      inputSchema: {
        statuses: z
          .array(z.enum(STATUSES))
          .optional()
          .describe(
            "Optional status filter. Defaults to stale, failed and pending — everything that still needs work.",
          ),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    handler(async ({ statuses }: { statuses?: VerificationStatus[] }) => {
      const state = await context.client.getState();
      const wanted = new Set<VerificationStatus>(statuses ?? ["stale", "failed", "pending"]);

      const tests = state.tests
        .filter((test) => wanted.has(test.status))
        .map((test) => ({
          id: test.id,
          name: test.name,
          status: test.status,
          description: test.description,
          durationMinutes: test.durationMinutes,
          verifiedVersions: test.verifiedVersions,
        }));

      const estimatedRetestMinutes = tests.reduce((total, test) => total + test.durationMinutes, 0);
      const inFlight = runningRuns(state).map((run) => ({
        runId: run.id,
        testId: run.testId,
        testName: labelFor(state, run.testId),
        engineerId: run.engineerId,
        startedAt: run.startedAt,
      }));

      return jsonResult({
        ok: true,
        revision: state.revision,
        stateVersion: state.stateVersion,
        statuses: [...wanted],
        outstandingCount: tests.length,
        estimatedRetestMinutes,
        tests,
        runningTests: inFlight,
        ...glanceResult([
          {
            type: "header",
            title: tests.length === 0 ? "No outstanding tests" : "Outstanding verification",
            icon: "checklist",
            trailing: statValue(`${estimatedRetestMinutes} min`),
          },
          ...(tests.length > 0
            ? [
                {
                  type: "list",
                  rows: tests.slice(0, MAX_GLANCE_ROWS).map((test) => ({
                    title: test.name,
                    subtitle: test.status,
                    trailing: `${test.durationMinutes} min`,
                  })),
                },
              ]
            : []),
        ]),
      });
    }),
  );
}
