#!/usr/bin/env -S bun run
/**
 * Phylo VoiceOS integration — MCP server.
 *
 * Default transport is stdio, which is what the VoiceOS `local-mcp` runtime
 * launches (see voiceos.integration.json). Set PHYLO_MCP_TRANSPORT=http to serve
 * Streamable HTTP instead, for the VoiceOS `remote-mcp` runtime.
 *
 *   bun mcp/server.ts                          # stdio, for VoiceOS local-mcp
 *   PHYLO_MCP_TRANSPORT=http bun mcp/server.ts # Streamable HTTP, for remote-mcp
 *
 * Logs go to stderr only: stdout carries the MCP protocol, and VoiceOS surfaces
 * stderr in the integration log view.
 */

import { createServer } from "node:http";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

import { PhyloApiClient } from "./apiClient";
import { ConfigError, loadConfig, type PhyloMcpConfig } from "./config";
import { registerPhyloTools } from "./tools";

export const SERVER_NAME = "phylo";
export const SERVER_VERSION = "0.1.0";

const SERVER_INSTRUCTIONS =
  "Phylo is version control and verification tracking for physical engineering. Engineers speak about " +
  "work they have done or are about to do on a robot. Use commit_changes only for work already performed, " +
  "simulate_changes for hypothetical questions, and always resolve component and test names through " +
  "list_components or get_pending_tests rather than guessing IDs. Every commit and test run is attributed " +
  "to the engineer this integration is configured as; never ask the engineer for an engineer ID. When a " +
  "tool reports a conflict, say so plainly: a completed test is not necessarily a currently valid test.";

export function createPhyloMcpServer(config: PhyloMcpConfig): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { instructions: SERVER_INSTRUCTIONS },
  );
  registerPhyloTools(server, { client: new PhyloApiClient(config), config });
  return server;
}

async function startStdio(config: PhyloMcpConfig): Promise<void> {
  const server = createPhyloMcpServer(config);
  await server.connect(new StdioServerTransport());
  console.error(
    `[phylo-mcp] stdio ready · backend ${config.baseUrl} · engineer ${config.engineerId}`,
  );
}

async function startHttp(config: PhyloMcpConfig, port: number): Promise<void> {
  // Stateless Streamable HTTP: a fresh server and transport per request, so
  // concurrent engineers never share MCP session state.
  const http = createServer((req, res) => {
    void (async () => {
      if (req.url?.split("?")[0] !== "/mcp") {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "Not found. The MCP endpoint is /mcp.", code: "NOT_FOUND" }));
        return;
      }

      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const raw = Buffer.concat(chunks).toString("utf8");

      let body: unknown;
      if (raw.length > 0) {
        try {
          body = JSON.parse(raw);
        } catch {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "Body is not valid JSON.", code: "INVALID_JSON" }));
          return;
        }
      }

      // One line per request so the VoiceOS log view shows whether tools are being called at all.
      const rpc = body as { method?: string; params?: { name?: string } } | undefined;
      console.error(
        `[phylo-mcp] ${req.method} /mcp ${rpc?.method ?? ""}${rpc?.params?.name ? ` ${rpc.params.name}` : ""}`,
      );

      const server = createPhyloMcpServer(config);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });

      try {
        await server.connect(transport);
        await transport.handleRequest(req, res, body);
      } catch (error) {
        console.error(`[phylo-mcp] http request failed: ${String(error)}`);
        if (!res.headersSent) {
          res.writeHead(500, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "MCP request failed.", code: "MCP_REQUEST_FAILED" }));
        }
      }
    })();
  });

  await new Promise<void>((resolve) => http.listen(port, resolve));
  console.error(
    `[phylo-mcp] streamable http ready on http://localhost:${port}/mcp · backend ${config.baseUrl} · engineer ${config.engineerId}`,
  );
}

async function main(): Promise<void> {
  let config: PhyloMcpConfig;
  try {
    config = loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(`[phylo-mcp] ${error.message}`);
      process.exit(1);
    }
    throw error;
  }

  const transport = (process.env.PHYLO_MCP_TRANSPORT ?? "stdio").toLowerCase();
  if (transport === "http") {
    const port = Number(process.env.PHYLO_MCP_PORT ?? 8787);
    if (!Number.isInteger(port) || port <= 0) {
      console.error(`[phylo-mcp] PHYLO_MCP_PORT must be a positive integer, received: ${port}`);
      process.exit(1);
    }
    await startHttp(config, port);
    return;
  }
  if (transport !== "stdio") {
    console.error(`[phylo-mcp] PHYLO_MCP_TRANSPORT must be "stdio" or "http", received: ${transport}`);
    process.exit(1);
  }
  await startStdio(config);
}

main().catch((error: unknown) => {
  console.error(`[phylo-mcp] fatal: ${error instanceof Error ? error.stack : String(error)}`);
  process.exit(1);
});
