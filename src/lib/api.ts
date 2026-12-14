// SERVER ONLY. Shared plumbing for src/app/api route handlers.
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { COMMIT_SOURCES, type ApiError, type ProjectState, type StateResponse } from "../types";
import { guestEngineer } from "../engine/versioning";
import { getStore, StoreConfigError } from "./store";

// ---------- Request schemas (mirror src/types/index.ts) ----------

const componentChange = z.object({
  componentId: z.string().min(1),
  action: z.string().min(1),
  description: z.string().optional(),
});
const engineerId = z.string().min(1).max(80);
const expectedStateVersion = z.number().int().nonnegative();

export const commitSchema = z.object({
  engineerId,
  message: z.string().min(1),
  reason: z.string().optional(),
  // "dashboard" is the pre-capture name for "manual"; older clients and stored commits still use it.
  source: z.enum([...COMMIT_SOURCES, "dashboard"]).optional().transform((s) => (s === "dashboard" ? "manual" : s)),
  transcript: z.string().max(2000).optional(),
  draftId: z.string().min(1).optional(),
  changes: z.array(componentChange).min(1),
  expectedStateVersion,
});

export const draftSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  selectedComponentId: z.string().min(1).optional(),
  engineerId,
  source: z.enum(["voice", "typed"]).optional(),
});

export const simulateSchema = z.object({ changes: z.array(componentChange).min(1) });

export const testSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), testId: z.string().min(1), engineerId, expectedStateVersion }),
  z.object({
    action: z.literal("complete"),
    runId: z.string().min(1),
    engineerId,
    result: z.enum(["passed", "failed"]),
    expectedStateVersion,
  }),
]);

export const dismissDraftSchema = z.object({ action: z.literal("dismiss"), draftId: z.string().min(1), engineerId, expectedStateVersion });

const short = z.string().trim().min(1).max(120);
export const telemetrySchema = z
  .object({ deviceId: short, firmwareVersion: short.optional(), serial: short.optional() })
  .refine((t) => t.firmwareVersion !== undefined || t.serial !== undefined, { message: "Report a firmwareVersion or a serial." });

export const ingestTestRunSchema = z.discriminatedUnion("action", [
  // `test` is a test id or its display name, so a rig does not need to know Phylo's ids.
  z.object({ action: z.literal("start"), test: short, engineerId }),
  z.object({ action: z.literal("report"), runId: z.string().min(1), result: z.enum(["passed", "failed"]), engineerId: engineerId.optional() }),
]);

// ---------- Responses ----------

export function errorResponse(status: number, code: string, error: string): Response {
  return Response.json({ error, code } satisfies ApiError, { status, headers: { "Cache-Control": "no-store" } });
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Parse and validate a JSON body. Returns the data or an error Response. */
export async function parseBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S> | Response> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return errorResponse(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
    return errorResponse(400, "VALIDATION_ERROR", detail);
  }
  return parsed.data;
}

function conflict(current: number, expected: number): Response {
  return errorResponse(
    409,
    "STATE_VERSION_CONFLICT",
    `Project state changed (expected stateVersion ${expected}, current ${current}). Refresh and retry.`,
  );
}

/** Map store/engine failures to structured responses. */
export function failure(e: unknown): Response {
  if (e instanceof StoreConfigError) return errorResponse(503, e.code, e.message);
  const err = e as { code?: unknown; message?: unknown };
  const message = typeof err?.message === "string" ? err.message : "Unexpected error";
  if (err?.code === "STATE_VERSION_CONFLICT") return errorResponse(409, "STATE_VERSION_CONFLICT", message);
  if (message === "Phylo engine contract placeholder") {
    return errorResponse(501, "ENGINE_NOT_IMPLEMENTED", "The engineering engine (src/engine) is not implemented yet.");
  }
  console.error("[phylo api]", e);
  return errorResponse(500, "INTERNAL_ERROR", message);
}

/** Engine threw on this input (unknown component/run, run already completed, ...). */
export function engineFailure(e: unknown): Response {
  const err = e as { code?: unknown; message?: unknown };
  if (err?.code === "STATE_VERSION_CONFLICT" || err?.message === "Phylo engine contract placeholder") return failure(e);
  const message = typeof err?.message === "string" ? err.message : "Engine rejected the request.";
  return errorResponse(422, typeof err?.code === "string" ? err.code : "ENGINE_REJECTED", message);
}

export async function loadState(): Promise<ProjectState | Response> {
  const state = await getStore().read();
  return state ?? errorResponse(503, "PROJECT_NOT_SEEDED", "No project state found. Run `npm run db:seed`.");
}

// ---------- Engineer attribution ----------
// Credentials: PHYLO_ENGINEER_TOKENS="tokenA=eng-a,tokenB=eng-b" (server-only), sent as `Authorization: Bearer <token>`.
// DEMO ONLY: unless PHYLO_DEMO_ENGINEER_SWITCHING=false, the body's engineerId is trusted when no token is sent,
// so the dashboard's engineer switcher works without secrets in the browser. This is not authentication.

function tokenMap(): Map<string, string> {
  const map = new Map<string, string>();
  for (const pair of (process.env.PHYLO_ENGINEER_TOKENS ?? "").split(",")) {
    const i = pair.indexOf("=");
    if (i > 0) map.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
  return map;
}

export function authorizeEngineer(req: Request, claimedId: string, state: ProjectState): Response | null {
  const header = req.headers.get("authorization");
  if (header) {
    const token = header.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
    const resolved = token ? tokenMap().get(token) : undefined;
    if (!resolved) return errorResponse(401, "INVALID_CREDENTIALS", "Unknown or malformed engineer token.");
    if (resolved !== claimedId) {
      return errorResponse(403, "ENGINEER_MISMATCH", `Token belongs to ${resolved}, but request claims ${claimedId}.`);
    }
  } else if (process.env.PHYLO_DEMO_ENGINEER_SWITCHING === "false") {
    return errorResponse(401, "UNAUTHENTICATED", "Send `Authorization: Bearer <engineer token>`.");
  }
  // Session guests are allowed only in demo switching mode: a token always names a stored engineer.
  if (!state.engineers.some((e) => e.id === claimedId) && (header || !guestEngineer(claimedId))) {
    return errorResponse(403, "UNKNOWN_ENGINEER", `Engineer ${claimedId} is not part of this project.`);
  }
  return null;
}

// ---------- Optimistic-concurrency mutation ----------

/**
 * read → authorize → version check → engine compute → conditional write.
 * The conditional write is the real guard; the early check just avoids pointless engine work.
 */
export async function mutate<T extends StateResponse>(
  req: Request,
  body: { engineerId: string; expectedStateVersion: number },
  compute: (state: ProjectState) => T,
  successStatus = 200,
): Promise<Response> {
  try {
    const state = await loadState();
    if (state instanceof Response) return state;

    const denied = authorizeEngineer(req, body.engineerId, state);
    if (denied) return denied;

    const expected = body.expectedStateVersion;
    if (state.stateVersion !== expected) return conflict(state.stateVersion, expected);

    let result: T;
    try {
      result = compute(state);
    } catch (e) {
      return engineFailure(e);
    }
    if (result.state.stateVersion !== expected + 1) {
      return errorResponse(500, "ENGINE_CONTRACT_VIOLATION", "Engine must increment stateVersion by exactly one.");
    }

    if (!(await getStore().writeIfVersion(expected, result.state))) {
      const latest = await getStore().read();
      return conflict(latest?.stateVersion ?? -1, expected);
    }
    return json(result, successStatus);
  } catch (e) {
    return failure(e);
  }
}

// ---------- Ingestion (test rigs and device telemetry) ----------
// Machines authenticate with one shared service token, PHYLO_INGEST_TOKEN. It is not an engineer
// credential: a rig names the engineer who owns the run, and telemetry has no engineer at all.

export function authorizeIngest(req: Request): Response | null {
  const expected = process.env.PHYLO_INGEST_TOKEN;
  if (!expected) return errorResponse(404, "NOT_FOUND", "Ingestion is disabled. Set PHYLO_INGEST_TOKEN to enable it.");
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return errorResponse(401, "UNAUTHENTICATED", "Send `Authorization: Bearer <ingest token>`.");
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return errorResponse(401, "INVALID_CREDENTIALS", "Wrong ingest token.");
  return null;
}

const INGEST_ATTEMPTS = 5;

/**
 * Like mutate(), for callers that cannot track stateVersion. The engine computes against the
 * state just read; if another writer wins the conditional write, read again and recompute.
 * `compute` returns the input state object itself to signal "nothing to write".
 */
export async function ingest<T extends StateResponse>(compute: (state: ProjectState) => T | Response, successStatus = 200): Promise<Response> {
  try {
    for (let attempt = 0; attempt < INGEST_ATTEMPTS; attempt++) {
      const state = await loadState();
      if (state instanceof Response) return state;
      let result: T | Response;
      try {
        result = compute(state);
      } catch (e) {
        return engineFailure(e);
      }
      if (result instanceof Response) return result;
      if (result.state === state) return json(result);
      if (await getStore().writeIfVersion(state.stateVersion, result.state)) return json(result, successStatus);
    }
    return errorResponse(409, "STATE_VERSION_CONFLICT", "Project state kept changing; retry the report.");
  } catch (e) {
    return failure(e);
  }
}

export const newContext = (prefix: string) => ({
  id: `${prefix}_${crypto.randomUUID()}`,
  timestamp: new Date().toISOString(),
});
