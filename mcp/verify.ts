/**
 * Smoke test for the Phylo VoiceOS integration.
 *
 * Launches mcp/server.ts exactly the way the VoiceOS `local-mcp` runtime does —
 * real MCP over stdio, using the command and args from voiceos.integration.json —
 * then checks the handshake, the tool surface against the manifest, and the
 * read-only tools against the preview fixtures.
 *
 *   bun mcp/verify.ts        (or: npx tsx mcp/verify.ts)
 *
 * Only read-only tools are called. Acting tools are never invoked with fixtures,
 * because fixtures execute literally and would mutate the real project. Their
 * refusal paths are checked instead: an unresolvable component name must record
 * nothing and leave stateVersion untouched.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import { MAX_GLANCE_BLOCKS } from "./glance";
import { READ_ONLY_TOOLS, TOOL_NAMES } from "./tools";

const here = dirname(fileURLToPath(import.meta.url));
const manifestPath = resolve(here, "voiceos.integration.json");
const previewPath = resolve(here, "voiceos.integration.preview.json");

interface ManifestTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: { type?: string; properties?: Record<string, unknown>; required?: string[] };
  confirmation?: unknown;
}

interface Manifest {
  schemaVersion: number;
  id: string;
  version: string;
  name: string;
  summary: string;
  runtime: { kind: string; command?: string; args?: string[]; url?: string };
  tools: ManifestTool[];
}

interface Preview {
  schemaVersion: number;
  tools: Record<string, { args: Record<string, unknown>; expectedGlanceBlocks?: number }>;
}

const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest;
const preview = JSON.parse(readFileSync(previewPath, "utf8")) as Preview;

let failures = 0;
let checks = 0;

function check(ok: boolean, label: string, detail?: string): boolean {
  checks += 1;
  if (ok) {
    console.log(`  ok   ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ""}`);
  }
  return ok;
}

function section(title: string): void {
  console.log(`\n${title}`);
}

function textOf(result: CallToolResult): string {
  return result.content
    .filter((block): block is { type: "text"; text: string } => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

function parsePayload(result: CallToolResult): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(textOf(result));
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function glanceBlockCount(payload: Record<string, unknown> | undefined): number | undefined {
  const glance = payload?._voiceos_glance as { blocks?: unknown[] } | undefined;
  return Array.isArray(glance?.blocks) ? glance.blocks.length : undefined;
}

async function main(): Promise<void> {
  section("Manifest");
  check(manifest.schemaVersion === 1, "schemaVersion is 1", String(manifest.schemaVersion));
  check(
    manifest.summary.length > 0 && manifest.summary.length <= 140,
    "summary is 1-140 characters",
    `${manifest.summary.length} characters`,
  );
  check(
    manifest.runtime.kind === "local-mcp" && typeof manifest.runtime.command === "string",
    "runtime is local-mcp with a launch command",
    JSON.stringify(manifest.runtime),
  );
  check(
    manifest.tools.every((tool) => /^[a-z][a-z0-9_]*$/.test(tool.name)),
    "every tool name is snake_case",
  );
  check(
    manifest.tools.every((tool) => (tool.description ?? "").length >= 40),
    "every manifest tool has a model-facing description",
  );
  for (const tool of manifest.tools) {
    const isReadOnly = (READ_ONLY_TOOLS as readonly string[]).includes(tool.name);
    check(
      isReadOnly ? tool.confirmation === undefined : tool.confirmation !== undefined,
      `${tool.name}: ${isReadOnly ? "read-only, no confirmation card" : "acting, declares a confirmation card"}`,
    );
  }
  check(
    Object.keys(preview.tools).every((name) => (READ_ONLY_TOOLS as readonly string[]).includes(name)),
    "preview fixtures cover read-only tools only",
    Object.keys(preview.tools).join(", "),
  );

  section("MCP handshake");
  const command = manifest.runtime.command ?? "bun";
  const args = manifest.runtime.args ?? ["server.ts"];
  const transport = new StdioClientTransport({
    command,
    args,
    cwd: here,
    env: {
      ...(process.env as Record<string, string>),
      PHYLO_ENGINEER_ID: process.env.PHYLO_ENGINEER_ID ?? "verify-engineer",
    },
    stderr: "pipe",
  });

  const client = new Client({ name: "phylo-verify", version: "0.1.0" });
  try {
    await client.connect(transport);
  } catch (error) {
    check(false, `launches "${command} ${args.join(" ")}" over stdio`, String(error));
    console.log(`\n${checks - failures}/${checks} checks passed, ${failures} failed.`);
    process.exit(1);
  }
  check(true, `launches "${command} ${args.join(" ")}" over stdio`);

  section("Tool surface");
  const listed = await client.listTools();
  const listedNames = listed.tools.map((tool) => tool.name).sort();
  const manifestNames = manifest.tools.map((tool) => tool.name).sort();
  const expectedNames = [...TOOL_NAMES].sort();

  check(
    JSON.stringify(listedNames) === JSON.stringify(manifestNames),
    "served tool names match the manifest exactly",
    `served ${listedNames.join(",")} vs manifest ${manifestNames.join(",")}`,
  );
  check(
    JSON.stringify(listedNames) === JSON.stringify(expectedNames),
    "served tool names match the required tool list",
    listedNames.join(","),
  );
  check(
    listed.tools.every((tool) => (tool.description ?? "").length >= 40),
    "every served tool has a model-facing description",
  );
  for (const tool of listed.tools) {
    const declared = manifest.tools.find((candidate) => candidate.name === tool.name);
    const servedProps = Object.keys(
      (tool.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties ?? {},
    ).sort();
    const declaredProps = Object.keys(declared?.inputSchema?.properties ?? {}).sort();
    check(
      JSON.stringify(servedProps) === JSON.stringify(declaredProps),
      `${tool.name}: input properties match the manifest`,
      `served ${servedProps.join(",")} vs manifest ${declaredProps.join(",")}`,
    );
  }

  section("Input validation");
  const badArgs = (await client.callTool({
    name: "simulate_changes",
    arguments: { changes: [] },
  })) as CallToolResult;
  check(badArgs.isError === true, "simulate_changes rejects an empty changes array");

  section("Read-only fixtures");
  let backendReachable = true;
  for (const [name, fixture] of Object.entries(preview.tools)) {
    const result = (await client.callTool({ name, arguments: fixture.args })) as CallToolResult;
    const payload = parsePayload(result);
    const blocks = glanceBlockCount(payload);
    const code = typeof payload?.code === "string" ? payload.code : undefined;

    if (code === "BACKEND_UNREACHABLE" || code === "ROUTE_NOT_IMPLEMENTED") {
      backendReachable = false;
      check(
        result.isError === true && blocks !== undefined,
        `${name}: reports the backend is ${
          code === "BACKEND_UNREACHABLE" ? "unreachable" : "missing its API routes"
        } without crashing`,
      );
      continue;
    }

    check(payload !== undefined, `${name}: returns JSON data for the model`, textOf(result).slice(0, 120));
    check(
      blocks !== undefined && blocks >= 1 && blocks <= MAX_GLANCE_BLOCKS,
      `${name}: returns 1-${MAX_GLANCE_BLOCKS} glance blocks`,
      String(blocks),
    );
  }

  if (!backendReachable) {
    console.log(
      `\nNo live Phylo state at ${process.env.PHYLO_API_BASE_URL ?? "http://localhost:3000"}: tool ` +
        `behaviour against real data was not exercised. Start a backend that serves /api/state — the ` +
        `Next.js app once its routes exist, or "node devBackendStub.mjs" — and re-run.`,
    );
  } else {
    section("Acting tools refuse rather than guess");
    const before = parsePayload(
      (await client.callTool({ name: "get_project_state", arguments: {} })) as CallToolResult,
    );
    const unresolvable = (await client.callTool({
      name: "commit_changes",
      arguments: {
        message: "Verification probe, must not be recorded",
        changes: [{ component: "zzz nonexistent component zzz", action: "replaced" }],
      },
    })) as CallToolResult;
    const payload = parsePayload(unresolvable);
    check(
      unresolvable.isError === true &&
        (payload?.code === "COMPONENT_NOT_FOUND" || payload?.code === "AMBIGUOUS_COMPONENT"),
      "commit_changes refuses an unresolvable component name",
      String(payload?.code),
    );
    const after = parsePayload(
      (await client.callTool({ name: "get_project_state", arguments: {} })) as CallToolResult,
    );
    check(
      before?.stateVersion === after?.stateVersion,
      "the refused commit did not change stateVersion",
      `${String(before?.stateVersion)} -> ${String(after?.stateVersion)}`,
    );
  }

  await client.close();

  console.log(`\n${checks - failures}/${checks} checks passed, ${failures} failed.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error: unknown) => {
  console.error(`verify failed: ${error instanceof Error ? error.stack : String(error)}`);
  process.exit(1);
});
