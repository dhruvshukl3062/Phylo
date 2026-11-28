import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { MAX_GLANCE_ROWS, glanceResult, jsonResult, statValue } from "../glance";
import { type ToolContext, handler } from "./context";
import { normalize } from "./resolve";

const DESCRIPTION =
  "List the physical components of the robot with their IDs, categories and current versions. " +
  "Use when the user asks what components exist, asks about a subsystem, or when a spoken component " +
  "name is ambiguous and you need the real names before committing a change. Read-only: it never " +
  "changes project state. Always resolve component names through this tool instead of guessing IDs.";

export function registerListComponents(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "list_components",
    {
      title: "List components",
      description: DESCRIPTION,
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe(
            'Optional spoken name fragment to filter on, such as "motor" or "front left". Omit to list everything.',
          ),
        category: z
          .string()
          .optional()
          .describe('Optional category filter, such as "drivetrain" or "power".'),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    handler(async ({ query, category }: { query?: string; category?: string }) => {
      const state = await context.client.getState();

      const tokens = query ? normalize(query).split(" ").filter(Boolean) : [];
      const categoryQuery = category ? normalize(category) : undefined;

      const matches = state.components.filter((component) => {
        const haystack = normalize(`${component.name} ${component.id} ${component.category}`);
        const matchesQuery = tokens.every((token) => haystack.includes(token));
        const matchesCategory =
          categoryQuery === undefined || normalize(component.category).includes(categoryQuery);
        return matchesQuery && matchesCategory;
      });

      const components = matches.map((component) => ({
        id: component.id,
        name: component.name,
        category: component.category,
        version: component.version,
        description: component.description,
      }));

      return jsonResult({
        ok: true,
        revision: state.revision,
        stateVersion: state.stateVersion,
        filter: { query: query ?? null, category: category ?? null },
        matchCount: components.length,
        totalComponents: state.components.length,
        components,
        ...glanceResult([
          {
            type: "header",
            title: query || category ? `Components matching "${query ?? category}"` : "Robot components",
            icon: "cube",
            trailing: statValue(`${components.length}/${state.components.length}`),
          },
          ...(components.length > 0
            ? [
                {
                  type: "list",
                  rows: components.slice(0, MAX_GLANCE_ROWS).map((component) => ({
                    title: component.name,
                    subtitle: component.category,
                    trailing: `v${component.version}`,
                  })),
                },
              ]
            : []),
        ]),
      });
    }),
  );
}
