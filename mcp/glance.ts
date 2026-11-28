/**
 * VoiceOS result helpers.
 *
 * Every tool result carries both data for the model to narrate and a glance card
 * for the notch. Per the VoiceOS result-card contract, the card travels inside
 * the JSON text payload under `_voiceos_glance` and never replaces the data.
 *
 * Reference: https://docs.voiceos.com/integrations/result-cards
 */

import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

export type GlanceBlock = Record<string, unknown> & { type: string };

export const MAX_GLANCE_BLOCKS = 3;
/** VoiceOS renders at most 6 rows in a list block. */
export const MAX_GLANCE_ROWS = 6;

export function glanceResult(blocks: GlanceBlock[]): { _voiceos_glance: { blocks: GlanceBlock[] } } {
  if (blocks.length === 0 || blocks.length > MAX_GLANCE_BLOCKS) {
    throw new Error(`glanceResult: pass 1-${MAX_GLANCE_BLOCKS} blocks, received ${blocks.length}`);
  }
  return { _voiceos_glance: { blocks } };
}

/** Serializes model-facing data plus an optional glance card into an MCP tool result. */
export function jsonResult(payload: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
  };
}

export interface ToolErrorPayload {
  code: string;
  message: string;
  /** What the voice agent should do next. Shown to the model, not spoken verbatim. */
  nextStep?: string;
  details?: Record<string, unknown>;
}

/**
 * A failed tool call. `isError` keeps the model from narrating a failure as success,
 * and the glance card states the problem without hiding it from the model.
 */
export function errorResult(payload: ToolErrorPayload): CallToolResult {
  const { code, message, nextStep, details } = payload;
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: JSON.stringify(
          {
            ok: false,
            code,
            message,
            ...(nextStep ? { nextStep } : {}),
            ...(details ? { details } : {}),
            ...glanceResult([
              { type: "header", title: "Phylo could not complete that", icon: "exclamationmark_triangle" },
              { type: "keyValue", pairs: [["Reason", truncate(message, 90)]] },
            ]),
          },
          null,
          2,
        ),
      },
    ],
  };
}

export function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, Math.max(0, max - 1))}…`;
}

/** Stats block values are capped at 20 characters by VoiceOS. */
export function statValue(value: string | number): string {
  return truncate(String(value), 20);
}
