// SERVER ONLY. Turns an engineer's words into a commit draft.
import type { CommitDraft, Component } from "../../types";
import { llmParseChange, type ChangeParser } from "./llm";
import { buildDraft, matchDraft, type DraftOptions } from "./matcher";

/**
 * The deterministic matcher always produces a draft. When a model is configured its
 * reading replaces the matcher's, unless the call fails, times out or names a part
 * that is not in the project, in which case the matcher's draft stands.
 */
export async function parseDraft(
  text: string,
  components: readonly Component[],
  options: DraftOptions = {},
  parse: ChangeParser = llmParseChange,
): Promise<CommitDraft> {
  const fallback = matchDraft(text, components, options);
  let parsed: Awaited<ReturnType<ChangeParser>> = null;
  try {
    parsed = await parse(text, components, options.selectedComponentId);
  } catch {
    parsed = null;
  }
  if (!parsed) return fallback;
  if (parsed.componentId && !components.some((c) => c.id === parsed.componentId)) return fallback;
  // The model was unsure but the words name a part outright: keep the deterministic match.
  // Two readings disagree, so the card asks the engineer to check the component.
  if (!parsed.componentId && fallback.componentId) {
    return { ...fallback, confidence: Math.min(fallback.confidence, 0.5), changeType: parsed.changeType, ...(parsed.reason ? { reason: parsed.reason } : {}) };
  }
  return buildDraft(text, components, { ...parsed, parser: "llm" }, options);
}
