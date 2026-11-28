import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { glanceResult, jsonResult, statValue } from "../glance";
import { type ToolContext, handler, labelFor, runningRuns } from "./context";

const DESCRIPTION =
  "Report the current Phylo project state: revision, component count, verification status counts and " +
  "which tests are running right now. Use when the user asks how the robot is doing, whether everything " +
  "is valid, what the current revision is, or who is testing what. Read-only.";

export function registerGetProjectState(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "get_project_state",
    {
      title: "Project status",
      description: DESCRIPTION,
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    handler(async () => {
      const state = await context.client.getState();

      const statusCounts = state.tests.reduce<Record<string, number>>((counts, test) => {
        counts[test.status] = (counts[test.status] ?? 0) + 1;
        return counts;
      }, {});

      const inFlight = runningRuns(state).map((run) => ({
        runId: run.id,
        testId: run.testId,
        testName: labelFor(state, run.testId),
        engineerId: run.engineerId,
        startedAt: run.startedAt,
      }));

      const valid = statusCounts.valid ?? 0;
      const stale = statusCounts.stale ?? 0;
      const failed = statusCounts.failed ?? 0;

      return jsonResult({
        ok: true,
        revision: state.revision,
        stateVersion: state.stateVersion,
        attributedEngineerId: context.config.engineerId,
        componentCount: state.components.length,
        dependencyCount: state.dependencies.length,
        commitCount: state.commits.length,
        tests: { total: state.tests.length, byStatus: statusCounts },
        runningTests: inFlight,
        engineers: state.engineers.map((engineer) => ({
          id: engineer.id,
          name: engineer.name,
          role: engineer.role,
        })),
        ...glanceResult([
          {
            type: "header",
            title: `Phylo revision ${state.revision}`,
            icon: "gearshape_2",
            trailing: statValue(`${state.components.length} parts`),
          },
          {
            type: "stats",
            items: [
              { label: "Valid", value: statValue(valid), tone: "positive" },
              { label: "Stale", value: statValue(stale), tone: stale > 0 ? "warning" : "neutral" },
              { label: "Failed", value: statValue(failed), tone: failed > 0 ? "negative" : "neutral" },
            ],
          },
        ]),
      });
    }),
  );
}
