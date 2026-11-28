/**
 * Configuration for the Phylo VoiceOS/MCP integration.
 *
 * Every value arrives through environment variables. VoiceOS injects setup fields
 * declared in `voiceos.integration.json` as env vars with matching names, so the
 * same loader serves a VoiceOS-launched server and a manually launched one.
 *
 * Engineer identity is deliberately NOT a tool argument: the voice model must not
 * be able to choose who a commit is attributed to. See mcp/README.md.
 */

export interface PhyloMcpConfig {
  /** Base URL of the Phylo Next.js backend, without a trailing slash. */
  baseUrl: string;
  /** Engineer ID used to attribute every commit and test run. */
  engineerId: string;
  /** Optional display name, used only in spoken/glance output. */
  engineerName?: string;
  /** Optional bearer token for the backend, when the backend requires one. */
  apiToken?: string;
  /** Per-request timeout in milliseconds. */
  requestTimeoutMs: number;
}

export class ConfigError extends Error {
  readonly code = "CONFIG_INVALID";

  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export const DEFAULT_BASE_URL = "http://localhost:3000";
export const DEFAULT_TIMEOUT_MS = 10_000;

function trimmed(value: string | undefined): string | undefined {
  const next = value?.trim();
  return next ? next : undefined;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): PhyloMcpConfig {
  const baseUrlRaw = trimmed(env.PHYLO_API_BASE_URL) ?? DEFAULT_BASE_URL;

  let parsed: URL;
  try {
    parsed = new URL(baseUrlRaw);
  } catch {
    throw new ConfigError(
      `PHYLO_API_BASE_URL is not a valid URL: ${baseUrlRaw}. Example: ${DEFAULT_BASE_URL}`,
    );
  }

  const engineerId = trimmed(env.PHYLO_ENGINEER_ID);
  if (!engineerId) {
    throw new ConfigError(
      "PHYLO_ENGINEER_ID is required so commits and test runs are attributed to a known engineer. " +
        "Set it to an engineer ID from the Phylo project roster (GET /api/state -> engineers[].id).",
    );
  }

  const timeoutRaw = trimmed(env.PHYLO_REQUEST_TIMEOUT_MS);
  const requestTimeoutMs = timeoutRaw === undefined ? DEFAULT_TIMEOUT_MS : Number(timeoutRaw);
  if (!Number.isFinite(requestTimeoutMs) || requestTimeoutMs <= 0) {
    throw new ConfigError(
      `PHYLO_REQUEST_TIMEOUT_MS must be a positive number of milliseconds, received: ${timeoutRaw}`,
    );
  }

  return {
    baseUrl: `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`,
    engineerId,
    engineerName: trimmed(env.PHYLO_ENGINEER_NAME),
    apiToken: trimmed(env.PHYLO_API_TOKEN),
    requestTimeoutMs,
  };
}
