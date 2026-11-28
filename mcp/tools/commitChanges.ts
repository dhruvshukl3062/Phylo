import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { CommitRequest, ComponentChange } from "../../src/types";
import { isStateVersionConflict } from "../apiClient";
import { MAX_GLANCE_ROWS, glanceResult, jsonResult, statValue, truncate } from "../glance";
import {
  ToolFailure,
  type ToolContext,
  assertKnownEngineer,
  clarificationFailure,
  handler,
  labelsFor,
} from "./context";
import { type ResolutionProblem, resolveByName, toProblem } from "./resolve";

const DESCRIPTION =
  "Record a REAL engineering commit for physical work the engineer has ALREADY performed, and let Phylo " +
  "mark the downstream verification tests stale. Use for completed, past-tense reports — " +
  '"I replaced the front-left motor because the bearings were damaged", "I swapped both front motors", ' +
  '"we re-torqued the gearbox mounts". Put every component the engineer mentioned in one call: one ' +
  "commit per spoken report, however many components it touched. Do NOT use this for hypothetical or " +
  'future phrasing ("what if", "should I", "I am about to") — use simulate_changes for those. If a ' +
  "component name matches more than one component, this tool records nothing and returns the candidates: " +
  "ask the engineer which one they mean and call again. The commit is attributed to the engineer this " +
  "integration is configured as, so never ask the engineer for an ID.";

export function registerCommitChanges(server: McpServer, context: ToolContext): void {
  server.registerTool(
    "commit_changes",
    {
      title: "Record engineering commit",
      description: DESCRIPTION,
      inputSchema: {
        message: z
          .string()
          .min(3)
          .describe(
            'Short summary of the work in the engineer\'s own words, such as "Replaced front-left drive motor".',
          ),
        reason: z
          .string()
          .optional()
          .describe(
            'Why the work was done, when the engineer said it — "bearings were damaged". Omit if not stated; do not invent one.',
          ),
        changes: z
          .array(
            z.object({
              component: z
                .string()
                .describe(
                  'Spoken component name or exact ID. Never invent an ID; if unsure, call list_components first.',
                ),
              action: z
                .string()
                .describe(
                  'What was done to this component: "replaced", "repaired", "adjusted", "rewired", "reinstalled".',
                ),
              description: z
                .string()
                .optional()
                .describe("Optional per-component detail, such as the part number fitted."),
            }),
          )
          .min(1)
          .describe(
            'One entry per physical component changed. A compound report such as "I replaced both front motors" is two entries in a single commit.',
          ),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    handler(
      async ({
        message,
        reason,
        changes,
      }: {
        message: string;
        reason?: string;
        changes: { component: string; action: string; description?: string }[];
      }) => {
        const state = await context.client.getState();
        const engineer = assertKnownEngineer(state, context.config);

        const problems: ResolutionProblem[] = [];
        const resolved: ComponentChange[] = [];
        const resolvedNames: string[] = [];
        const seen = new Map<string, string>();

        for (const change of changes) {
          const resolution = resolveByName(state.components, change.component, (item) => item.category);
          if (resolution.status !== "resolved") {
            problems.push(toProblem(change.component, resolution));
            continue;
          }
          const previous = seen.get(resolution.match.id);
          if (previous !== undefined) {
            throw new ToolFailure(
              "DUPLICATE_COMPONENT",
              `Nothing was recorded. "${change.component}" and "${previous}" both resolve to ${resolution.match.name}.`,
              "Ask the engineer which distinct components they changed, then call again with one entry per component.",
            );
          }
          seen.set(resolution.match.id, change.component);
          resolved.push({
            componentId: resolution.match.id,
            action: change.action,
            ...(change.description === undefined ? {} : { description: change.description }),
          });
          resolvedNames.push(resolution.match.name);
        }

        if (problems.length > 0) throw clarificationFailure(problems);

        const request: CommitRequest = {
          engineerId: engineer.id,
          message,
          ...(reason === undefined ? {} : { reason }),
          source: "voice",
          changes: resolved,
          expectedStateVersion: state.stateVersion,
        };

        let response;
        try {
          response = await context.client.createCommit(request);
        } catch (error) {
          if (!isStateVersionConflict(error)) throw error;

          // Another engineer committed between the read and the write. The commit is
          // NOT replayed: the engineer must hear what changed and confirm again.
          const fresh = await context.client.getState().catch(() => null);
          const latest = fresh?.commits.slice().sort((a, b) => b.revision - a.revision)[0];
          throw new ToolFailure(
            "STATE_VERSION_CONFLICT",
            `Nothing was recorded. The project changed while that was being reported ` +
              `(expected state version ${state.stateVersion}, now ${fresh?.stateVersion ?? "unknown"}).` +
              (latest ? ` Most recent commit: "${latest.message}" by ${latest.author.name}.` : ""),
            "Tell the engineer the project moved underneath them, say what the latest change was, and ask whether to record their change anyway. Do not retry without an answer.",
            {
              expectedStateVersion: state.stateVersion,
              currentStateVersion: fresh?.stateVersion ?? null,
              attemptedChanges: resolvedNames,
            },
          );
        }

        const { state: nextState, commit } = response;
        const invalidatedTests = labelsFor(nextState, commit.affectedTestIds);
        const retestMinutes = commit.affectedTestIds.reduce((total, testId) => {
          const test = nextState.tests.find((candidate) => candidate.id === testId);
          return total + (test?.durationMinutes ?? 0);
        }, 0);

        return jsonResult({
          ok: true,
          commitId: commit.id,
          revision: commit.revision,
          stateVersion: nextState.stateVersion,
          attributedTo: { id: commit.author.id, name: commit.author.name, role: commit.author.role },
          message: commit.message,
          reason: commit.reason ?? null,
          committedComponents: commit.changes.map((change) => ({
            componentId: change.componentId,
            componentName:
              nextState.components.find((item) => item.id === change.componentId)?.name ??
              change.componentId,
            action: change.action,
            previousVersion: commit.beforeVersions[change.componentId] ?? null,
            newVersion: commit.afterVersions[change.componentId] ?? null,
          })),
          affectedComponents: labelsFor(nextState, commit.affectedComponentIds),
          invalidatedTests,
          invalidatedTestIds: commit.affectedTestIds,
          estimatedRetestMinutes: retestMinutes,
          ...glanceResult([
            {
              type: "header",
              title: truncate(commit.message, 48),
              icon: "checkmark_seal",
              trailing: statValue(`r${commit.revision}`),
            },
            {
              type: "stats",
              items: [
                { label: "Changed", value: statValue(commit.changes.length) },
                {
                  label: "Now stale",
                  value: statValue(invalidatedTests.length),
                  tone: invalidatedTests.length > 0 ? "warning" : "positive",
                },
                { label: "Retest", value: statValue(`${retestMinutes}m`) },
              ],
            },
            ...(invalidatedTests.length > 0
              ? [
                  {
                    type: "list",
                    rows: invalidatedTests.slice(0, MAX_GLANCE_ROWS).map((name) => ({
                      title: name,
                      subtitle: "needs retesting",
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
