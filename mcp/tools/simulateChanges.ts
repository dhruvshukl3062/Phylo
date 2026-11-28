import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { ComponentChange } from "../../src/types";
import { MAX_GLANCE_ROWS, glanceResult, jsonResult, statValue } from "../glance";
import { type ToolContext, clarificationFailure, handler, labelsFor } from "./context";
import { type ResolutionProblem, resolveByName, toProblem } from "./resolve";

const DESCRIPTION =
  "Predict the impact of a hypothetical component change WITHOUT recording anything: which components and " +
  'verification tests would be affected and how long retesting would take. Use for conditional or future ' +
  'phrasing — "what happens if I replace the battery", "would that invalidate the drivetrain tests", ' +
  '"should I swap the gearbox". This tool is read-only and never changes project state, so prefer it ' +
  "whenever the engineer has not actually performed the work yet. If the engineer has already made the " +
  "change (past tense), use commit_changes instead.";

export function registerSimulateChanges(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "simulate_changes",
    {
      title: "Simulate change",
      description: DESCRIPTION,
      inputSchema: {
        changes: z
          .array(
            z.object({
              component: z
                .string()
                .describe(
                  'Spoken component name or exact ID, such as "battery" or "front-left motor". Never invent an ID.',
                ),
              action: z
                .string()
                .optional()
                .describe('Hypothetical action, such as "replace" or "rewire". Defaults to "replace".'),
              description: z.string().optional().describe("Optional extra detail from the engineer."),
            }),
          )
          .min(1)
          .describe(
            "One entry per hypothetical component. Include every component the engineer mentioned so compound questions are simulated together.",
          ),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    handler(
      async ({
        changes,
      }: {
        changes: { component: string; action?: string; description?: string }[];
      }) => {
        const state = await context.client.getState();

        const problems: ResolutionProblem[] = [];
        const resolved: ComponentChange[] = [];
        const resolvedNames: string[] = [];

        for (const change of changes) {
          const resolution = resolveByName(state.components, change.component, (item) => item.category);
          if (resolution.status !== "resolved") {
            problems.push(toProblem(change.component, resolution));
            continue;
          }
          resolved.push({
            componentId: resolution.match.id,
            action: change.action ?? "replace",
            ...(change.description === undefined ? {} : { description: change.description }),
          });
          resolvedNames.push(resolution.match.name);
        }

        if (problems.length > 0) throw clarificationFailure(problems);

        const simulation = await context.client.simulate(resolved);
        const affectedTests = labelsFor(state, simulation.affectedTestIds);

        return jsonResult({
          ok: true,
          hypothetical: true,
          stateMutated: false,
          revision: state.revision,
          stateVersion: state.stateVersion,
          simulated: resolved.map((change, index) => ({
            componentId: change.componentId,
            componentName: resolvedNames[index],
            action: change.action,
          })),
          affectedComponents: labelsFor(state, simulation.affectedComponentIds),
          affectedComponentIds: simulation.affectedComponentIds,
          affectedTests,
          affectedTestIds: simulation.affectedTestIds,
          estimatedRetestMinutes: simulation.estimatedRetestMinutes,
          dependencyPaths: simulation.dependencyPaths.map((path) => labelsFor(state, path)),
          ...glanceResult([
            {
              type: "header",
              title: `What if: ${resolvedNames.join(" + ")}`,
              icon: "wand_and_stars",
              trailing: statValue(`${simulation.estimatedRetestMinutes} min`),
            },
            {
              type: "stats",
              items: [
                { label: "Components", value: statValue(simulation.affectedComponentIds.length) },
                {
                  label: "Tests",
                  value: statValue(simulation.affectedTestIds.length),
                  tone: simulation.affectedTestIds.length > 0 ? "warning" : "neutral",
                },
                { label: "Retest", value: statValue(`${simulation.estimatedRetestMinutes}m`) },
              ],
            },
            ...(affectedTests.length > 0
              ? [
                  {
                    type: "list",
                    rows: affectedTests.slice(0, MAX_GLANCE_ROWS).map((name) => ({
                      title: name,
                      subtitle: "would go stale",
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
