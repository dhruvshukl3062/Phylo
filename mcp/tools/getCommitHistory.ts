import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { MAX_GLANCE_ROWS, glanceResult, jsonResult, statValue, truncate } from "../glance";
import { ToolFailure, type ToolContext, clarificationFailure, handler, labelsFor } from "./context";
import { resolveByName, toProblem } from "./resolve";

const DESCRIPTION =
  "Read the engineering commit history: who changed which components, when, why, and which verification " +
  'tests each change invalidated. Use when the user asks "what changed since my last shift", "what did ' +
  '[engineer] do", "why is this test stale" or "show me the recent changes". Read-only. Filter by ' +
  "engineer, component or timestamp instead of fetching everything.";

export function registerGetCommitHistory(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "get_commit_history",
    {
      title: "Commit history",
      description: DESCRIPTION,
      inputSchema: {
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe("Maximum number of commits to return, newest first. Defaults to 10."),
        engineer: z
          .string()
          .optional()
          .describe(
            'Optional engineer name or ID to filter by. Use "me" for the engineer this integration is configured as.',
          ),
        component: z
          .string()
          .optional()
          .describe("Optional component name to filter by: only commits that modified it are returned."),
        since: z
          .string()
          .optional()
          .describe(
            "Optional ISO 8601 UTC timestamp. Only commits at or after this time are returned. Use for questions about a shift or a time window.",
          ),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    handler(
      async ({
        limit,
        engineer,
        component,
        since,
      }: {
        limit?: number;
        engineer?: string;
        component?: string;
        since?: string;
      }) => {
        const state = await context.client.getState();

        let engineerId: string | undefined;
        if (engineer !== undefined) {
          const query = engineer.trim().toLowerCase() === "me" ? context.config.engineerId : engineer;
          const resolution = resolveByName(state.engineers, query, (item) => item.role);
          if (resolution.status !== "resolved") {
            throw clarificationFailure([toProblem(engineer, resolution)]);
          }
          engineerId = resolution.match.id;
        }

        let componentId: string | undefined;
        if (component !== undefined) {
          const resolution = resolveByName(state.components, component, (item) => item.category);
          if (resolution.status !== "resolved") {
            throw clarificationFailure([toProblem(component, resolution)]);
          }
          componentId = resolution.match.id;
        }

        let sinceMs: number | undefined;
        if (since !== undefined) {
          sinceMs = Date.parse(since);
          if (Number.isNaN(sinceMs)) {
            throw new ToolFailure(
              "INVALID_TIMESTAMP",
              `"${since}" is not a valid ISO 8601 timestamp.`,
              "Ask the engineer for a clearer time window, or omit the filter.",
            );
          }
        }

        const filtered = state.commits
          .filter((commit) => (engineerId === undefined ? true : commit.author.id === engineerId))
          .filter((commit) =>
            componentId === undefined
              ? true
              : commit.changes.some((change) => change.componentId === componentId),
          )
          .filter((commit) => (sinceMs === undefined ? true : Date.parse(commit.timestamp) >= sinceMs))
          .slice()
          .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp) || b.revision - a.revision);

        const commits = filtered.slice(0, limit ?? 10).map((commit) => ({
          id: commit.id,
          revision: commit.revision,
          timestamp: commit.timestamp,
          author: commit.author,
          message: commit.message,
          reason: commit.reason,
          changes: commit.changes.map((change) => ({
            componentId: change.componentId,
            componentName:
              state.components.find((item) => item.id === change.componentId)?.name ?? change.componentId,
            action: change.action,
            description: change.description,
          })),
          invalidatedTests: labelsFor(state, commit.affectedTestIds),
          beforeVersions: commit.beforeVersions,
          afterVersions: commit.afterVersions,
        }));

        return jsonResult({
          ok: true,
          revision: state.revision,
          stateVersion: state.stateVersion,
          filter: {
            engineerId: engineerId ?? null,
            componentId: componentId ?? null,
            since: since ?? null,
            limit: limit ?? 10,
          },
          matchCount: filtered.length,
          returnedCount: commits.length,
          commits,
          ...glanceResult([
            {
              type: "header",
              title: "Engineering history",
              icon: "clock_arrow_circlepath",
              trailing: statValue(`${filtered.length} commits`),
            },
            ...(commits.length > 0
              ? [
                  {
                    type: "list",
                    rows: commits.slice(0, MAX_GLANCE_ROWS).map((commit) => ({
                      title: truncate(commit.message, 48),
                      subtitle: `${commit.author.name} · r${commit.revision}`,
                      trailing: `${commit.invalidatedTests.length} stale`,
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
