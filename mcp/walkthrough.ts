/**
 * End-to-end walkthrough of the AGENTS.md demo script, spoken by two engineers.
 *
 * Drives all eight MCP tools over real MCP stdio against mcp/devBackendStub.mjs,
 * asserting the behaviour the voice demo depends on: name resolution, compound
 * commits, read-only simulation, attribution, mid-run conflict detection and
 * refusal to retry a version conflict.
 *
 *   node mcp/devBackendStub.mjs        # terminal 1
 *   bun mcp/walkthrough.ts             # terminal 2
 *
 * Point it at a different backend with PHYLO_WALKTHROUGH_BASE_URL. The engineer
 * IDs below (eng_a, eng_b) must exist in that backend's roster.
 */
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const BASE = process.env.PHYLO_WALKTHROUGH_BASE_URL ?? "http://localhost:4311";
const HERE = dirname(fileURLToPath(import.meta.url));

let pass = 0;
let fail = 0;

function assert(ok: boolean, label: string, detail?: unknown) {
  if (ok) { pass += 1; console.log(`  ok   ${label}`); }
  else { fail += 1; console.log(`  FAIL ${label}`, detail === undefined ? "" : JSON.stringify(detail)); }
}

async function engineer(id: string) {
  const transport = new StdioClientTransport({
    command: "bun",
    args: ["server.ts"],
    cwd: HERE,
    env: { ...(process.env as Record<string, string>), PHYLO_API_BASE_URL: BASE, PHYLO_ENGINEER_ID: id },
    stderr: "pipe",
  });
  const client = new Client({ name: `voice-${id}`, version: "0.1.0" });
  await client.connect(transport);
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const result: any = await client.callTool({ name, arguments: args });
  const text = result.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n");
  return { isError: result.isError === true, payload: JSON.parse(text) as any };
}

const stateVersion = async () => (await (await fetch(`${BASE}/api/state`)).json()).state.stateVersion;
const writeAttempts = async () => (await (await fetch(`${BASE}/__write_attempts`)).json()).writeAttempts;

const engA = await engineer("eng_a");
const engB = await engineer("eng_b");

console.log('\n1. "What components are on the drivetrain?" (Engineer A)');
{
  const { payload } = await call(engA, "list_components", { query: "motor" });
  assert(payload.matchCount === 2, "resolves two motors by spoken fragment", payload.components?.map((c: any) => c.name));
}

console.log('\n2. "What happens if I replace the battery?" (read-only)');
{
  const before = await stateVersion();
  const { payload } = await call(engA, "simulate_changes", { changes: [{ component: "battery" }] });
  const after = await stateVersion();
  assert(payload.stateMutated === false && before === after, "simulation did not mutate state", { before, after });
  assert(payload.affectedTests.includes("Drivetrain Calibration") && payload.affectedTests.includes("Endurance Run"),
    "projects both downstream tests", payload.affectedTests);
  assert(payload.estimatedRetestMinutes === 75, "estimates retest minutes", payload.estimatedRetestMinutes);
  assert(payload.dependencyPaths.some((p: string[]) => p[0] === "Main Battery Pack"), "returns named dependency paths", payload.dependencyPaths?.[0]);
}

console.log('\n3. "Start drivetrain calibration." (Engineer A)');
let runId = "";
{
  const { payload } = await call(engA, "start_test", { test: "drivetrain calibration" });
  runId = payload.runId;
  assert(payload.status === "running", "run started", payload.status);
  assert(payload.attributedTo.id === "eng_a", "attributed to the configured engineer", payload.attributedTo);
  assert(payload.snapshotComponentVersions.length >= 3, "snapshotted relevant component versions", payload.snapshotComponentVersions?.length);
}

console.log('\n4. "I replaced the front-left motor because the bearings were damaged." (Engineer B)');
{
  const { payload } = await call(engB, "commit_changes", {
    message: "Replaced front-left drive motor",
    reason: "bearings were damaged",
    changes: [{ component: "front-left motor", action: "replaced" }],
  });
  assert(payload.attributedTo.id === "eng_b", "commit attributed to Engineer B", payload.attributedTo);
  assert(payload.committedComponents[0].previousVersion === 1 && payload.committedComponents[0].newVersion === 2,
    "component version incremented", payload.committedComponents?.[0]);
  assert(payload.invalidatedTests.includes("Drivetrain Calibration"), "downstream test marked stale", payload.invalidatedTests);
  assert(!payload.invalidatedTests.includes("Arm Repeatability"), "unrelated test untouched", payload.invalidatedTests);
  assert(payload.reason === "bearings were damaged", "spoken reason preserved", payload.reason);
}

console.log('\n5. "I replaced both front motors." (compound, one commit)');
{
  const { payload } = await call(engB, "commit_changes", {
    message: "Replaced both front drive motors",
    changes: [
      { component: "front-left motor", action: "replaced" },
      { component: "front-right motor", action: "replaced" },
    ],
  });
  assert(payload.committedComponents.length === 2, "two components in a single commit", payload.committedComponents?.length);
  assert(new Set(payload.committedComponents.map((c: any) => c.componentId)).size === 2, "distinct component IDs resolved");
}

console.log("\n6. Ambiguous and unknown component names never guess");
{
  const before = await stateVersion();
  const ambiguous = await call(engB, "commit_changes", { message: "Replaced a motor", changes: [{ component: "motor", action: "replaced" }] });
  assert(ambiguous.isError && ambiguous.payload.code === "AMBIGUOUS_COMPONENT", "ambiguous name refused", ambiguous.payload.code);
  assert(ambiguous.payload.details.problems[0].candidates.length === 2, "candidates offered for clarification", ambiguous.payload.details?.problems?.[0]);

  const unknown = await call(engB, "commit_changes", { message: "Replaced the flux capacitor", changes: [{ component: "flux capacitor", action: "replaced" }] });
  assert(unknown.isError && unknown.payload.code === "COMPONENT_NOT_FOUND", "unknown name refused", unknown.payload.code);
  assert(before === (await stateVersion()), "neither refusal mutated state");
}

console.log('\n7. "The drivetrain calibration passed." (Engineer A — hardware changed mid-run)');
{
  const { payload } = await call(engA, "complete_test", { result: "passed", test: "drivetrain calibration" });
  assert(payload.runId === runId, "resolved the engineer's own run without an ID", payload.runId);
  assert(payload.runStatus === "conflict", "run flagged as conflicting", payload.runStatus);
  assert(payload.validForCurrentConfiguration === false, "result not valid for current configuration");
  assert(payload.reportedResult === "passed", "reported pass retained in the payload");
  assert(payload.conflictingComponents.length === 2, "names the components that changed mid-run", payload.conflictingComponents);
  assert(typeof payload.narration === "string" && payload.narration.includes("does not verify"), "gives the agent a conflict narration");
}

console.log('\n8. "What tests are still outstanding?" / "What changed since my last shift?"');
{
  const pending = await call(engA, "get_pending_tests", {});
  assert(pending.payload.tests.some((t: any) => t.name === "Drivetrain Calibration"), "stale test listed", pending.payload.tests?.map((t: any) => t.name));
  assert(!pending.payload.tests.some((t: any) => t.name === "Arm Repeatability"), "valid test not listed");
  assert(pending.payload.estimatedRetestMinutes > 0, "totals retest minutes", pending.payload.estimatedRetestMinutes);

  const mine = await call(engB, "get_commit_history", { engineer: "me", limit: 5 });
  assert(mine.payload.commits.length === 2 && mine.payload.commits.every((c: any) => c.author.id === "eng_b"), "history filtered to the speaking engineer", mine.payload.commits?.length);

  const since = await call(engA, "get_commit_history", { since: new Date(Date.now() + 60_000).toISOString() });
  assert(since.payload.commits.length === 0, "future 'since' window returns nothing", since.payload.commits?.length);

  const byComponent = await call(engA, "get_commit_history", { component: "front-right motor" });
  assert(byComponent.payload.commits.length === 1, "history filtered by component", byComponent.payload.commits?.length);
}

console.log("\n9. Identity that is not on the project roster is refused");
{
  const stranger = await engineer("eng_nobody");
  const result = await call(stranger, "commit_changes", { message: "Replaced the gearbox", changes: [{ component: "gearbox", action: "replaced" }] });
  assert(result.isError && result.payload.code === "ENGINEER_NOT_ON_PROJECT", "unknown engineer cannot commit", result.payload.code);
  const read = await call(stranger, "get_pending_tests", {});
  assert(read.isError !== true, "reads still work for an unconfigured identity");
  await stranger.close();
}

console.log("\n10. Concurrent write conflict is reported, never silently retried");
// Uses the stub-only /__force_conflict and /__write_attempts control endpoints.
{
  await fetch(`${BASE}/__force_conflict`);
  const before = await writeAttempts();
  const result = await call(engB, "commit_changes", { message: "Replaced the gearbox", changes: [{ component: "gearbox", action: "replaced" }] });
  const after = await writeAttempts();
  assert(result.isError && result.payload.code === "STATE_VERSION_CONFLICT", "409 surfaced to the agent", result.payload.code);
  assert(after - before === 1, "exactly one write attempt: no silent retry", { before, after });
  assert(typeof result.payload.nextStep === "string" && result.payload.nextStep.includes("Do not retry"), "agent told not to retry unattended");
}

console.log("\n11. Backend down is reported, not crashed through");
{
  const offline = await (async () => {
    const transport = new StdioClientTransport({
      command: "bun", args: ["server.ts"], cwd: HERE,
      env: { ...(process.env as Record<string, string>), PHYLO_API_BASE_URL: "http://localhost:4399", PHYLO_ENGINEER_ID: "eng_a" },
      stderr: "pipe",
    });
    const client = new Client({ name: "voice-offline", version: "0.1.0" });
    await client.connect(transport);
    return client;
  })();
  const result = await call(offline, "get_project_state", {});
  assert(result.isError && result.payload.code === "BACKEND_UNREACHABLE", "unreachable backend reported", result.payload.code);
  await offline.close();
}

await engA.close();
await engB.close();
console.log(`\n${pass}/${pass + fail} assertions passed, ${fail} failed.`);
process.exit(fail === 0 ? 0 : 1);
