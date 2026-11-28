import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { ToolContext } from "./context";
import { registerCommitChanges } from "./commitChanges";
import { registerCompleteTest } from "./completeTest";
import { registerGetCommitHistory } from "./getCommitHistory";
import { registerGetPendingTests } from "./getPendingTests";
import { registerGetProjectState } from "./getProjectState";
import { registerListComponents } from "./listComponents";
import { registerSimulateChanges } from "./simulateChanges";
import { registerStartTest } from "./startTest";

/** Tool names in the order they are registered. Must match voiceos.integration.json. */
export const TOOL_NAMES = [
  "list_components",
  "get_project_state",
  "get_pending_tests",
  "get_commit_history",
  "simulate_changes",
  "commit_changes",
  "start_test",
  "complete_test",
] as const;

/** Tools that never mutate project state. */
export const READ_ONLY_TOOLS = [
  "list_components",
  "get_project_state",
  "get_pending_tests",
  "get_commit_history",
  "simulate_changes",
] as const;

export function registerPhyloTools(server: McpServer, context: ToolContext): void {
  registerListComponents(server, context);
  registerGetProjectState(server, context);
  registerGetPendingTests(server, context);
  registerGetCommitHistory(server, context);
  registerSimulateChanges(server, context);
  registerCommitChanges(server, context);
  registerStartTest(server, context);
  registerCompleteTest(server, context);
}

export type { ToolContext };
