// Deterministic change parser. Pure: no I/O, no model, safe to run in the browser.
// It turns "I replaced the front left motor because the bearings were damaged" into a
// CommitDraft. It only proposes; the engineer confirms and the engine computes impact.
import type { ChangeType, CommitDraft, CommitSource, Component } from "../../types";

export interface DraftOptions {
  selectedComponentId?: string;
  engineerId?: string;
  source?: CommitSource;
}

const POSITION = new Set(["front", "rear", "back", "left", "right"]);
const REASON = /\b(?:because of|because|since|due to)\b\s*(.+)$/i;

// First match wins, so the more specific kinds come first.
const CHANGE_WORDS: [ChangeType, RegExp][] = [
  ["firmware", /\b(firmware|flash(?:ed|ing)?|reflash(?:ed)?|software update)\b/],
  ["replaced", /\b(replac(?:e|ed|ing)|swapp?(?:ed|ing)?|chang(?:e|ed) out|new)\b/],
  ["removed", /\b(remov(?:e|ed|ing)|took off|taken off|pulled|detach(?:ed)?)\b/],
  ["added", /\b(add(?:ed|ing)?|install(?:ed|ing)?|mount(?:ed|ing)?|fitted)\b/],
  ["adjusted", /\b(adjust(?:ed|ing)?|tighten(?:ed)?|align(?:ed)?|re-?seat(?:ed)?|tun(?:e|ed)|repair(?:ed)?|fix(?:ed)?|calibrat(?:e|ed))\b/],
];

function singular(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  return word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
}

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map(singular);
}

/** Start index of the phrase in the text, or -1. */
function indexOfPhrase(haystack: string[], needle: string[]): number {
  if (needle.length === 0) return -1;
  for (let i = 0; i + needle.length <= haystack.length; i++) {
    if (needle.every((t, j) => haystack[i + j] === t)) return i;
  }
  return -1;
}

const contains = (haystack: string[], needle: string[]): boolean => indexOfPhrase(haystack, needle) >= 0;

/** How well one name for a component matches the description. 0 means no match. */
function scorePhrase(text: string[], textSet: Set<string>, phrase: string[]): number {
  if (phrase.length === 0) return 0;
  // "front right motor" must never match a sentence that says "front left".
  if (phrase.some((t) => POSITION.has(t) && !textSet.has(t))) return 0;
  const matched = phrase.filter((t) => textSet.has(t)).length;
  if (matched / phrase.length < 0.6) return 0;
  return (matched * matched) / phrase.length + (contains(text, phrase) ? 0.5 : 0);
}

export interface ComponentMatch {
  componentId: string | null;
  confidence: number;
}

export function matchComponent(text: string, components: readonly Component[]): ComponentMatch {
  const words = tokens(text);
  const wordSet = new Set(words);
  const scored = components
    .map((component) => {
      const names = [component.name, component.id, ...(component.aliases ?? [])].map(tokens);
      const score = Math.max(...names.map((name) => scorePhrase(words, wordSet, name)));
      // The longest name of this component that appears word for word, as a span of the text.
      const span = names
        .map((name) => ({ start: indexOfPhrase(words, name), length: name.length }))
        .filter((s) => s.start >= 0)
        .sort((a, b) => b.length - a.length)[0];
      return { id: component.id, score, span };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);

  const [best, second] = scored;
  if (!best) return { componentId: null, confidence: 0 };
  // "the wheel encoder on the front-left motor" names two parts outright. The longer name must not
  // win by default, so the engineer chooses. A name inside a longer one ("arm" in "arm controller")
  // is the same mention, not a second part.
  const named = scored.filter((c) => c.span);
  const separate = named.filter(
    (c) => !named.some((o) => o !== c && o.span!.length > c.span!.length && o.span!.start <= c.span!.start && o.span!.start + o.span!.length >= c.span!.start + c.span!.length),
  );
  if (separate.length > 1) return { componentId: null, confidence: 0.2 };
  // Two parts fit equally well ("the motor"): do not guess.
  if (second && second.score === best.score) return { componentId: null, confidence: 0.2 };
  return { componentId: best.id, confidence: best.span ? 0.9 : 0.6 };
}

export function matchChangeType(text: string): ChangeType | null {
  const lower = text.toLowerCase();
  return CHANGE_WORDS.find(([, pattern]) => pattern.test(lower))?.[0] ?? null;
}

export function extractReason(text: string): string | undefined {
  const reason = text.match(REASON)?.[1]?.trim().replace(/[.!\s]+$/, "");
  return reason ? reason.charAt(0).toUpperCase() + reason.slice(1) : undefined;
}

export function draftMessage(changeType: ChangeType, component: Component | undefined): string {
  if (!component) return "Hardware change";
  // "Front-left motor" reads better lower-cased mid-sentence; acronyms such as "IMU" stay as they are.
  const name = /^[A-Z][a-z-]+(\s|$)/.test(component.name) ? component.name.charAt(0).toLowerCase() + component.name.slice(1) : component.name;
  if (changeType === "firmware") return `Updated firmware on ${name}`;
  return `${changeType.charAt(0).toUpperCase()}${changeType.slice(1)} ${name}`;
}

/** Assemble a draft from parsed fields. Shared by the matcher and the model-backed parser. */
export function buildDraft(
  text: string,
  components: readonly Component[],
  fields: { componentId: string | null; changeType: ChangeType; reason?: string; confidence: number; parser: CommitDraft["parser"] },
  options: DraftOptions = {},
): CommitDraft {
  const selected = options.selectedComponentId ? components.find((c) => c.id === options.selectedComponentId) : undefined;
  // What the engineer selected on the twin or graph wins over anything inferred from words.
  const component = selected ?? components.find((c) => c.id === fields.componentId);
  return {
    componentId: component?.id ?? null,
    changeType: fields.changeType,
    ...(component ? { fromVersion: component.version, toVersion: component.version + 1 } : {}),
    message: draftMessage(fields.changeType, component),
    ...(fields.reason ? { reason: fields.reason } : {}),
    ...(options.engineerId ? { engineerId: options.engineerId } : {}),
    source: options.source ?? "typed",
    transcript: text.trim(),
    // If the words clearly name a different part than the selection, keep the selection but ask the engineer to check.
    confidence: selected ? (fields.componentId && fields.componentId !== selected.id && fields.confidence >= 0.6 ? 0.5 : 1) : component ? fields.confidence : 0,
    parser: fields.parser,
  };
}

export function matchDraft(text: string, components: readonly Component[], options: DraftOptions = {}): CommitDraft {
  // Parts named only in the reason ("...because the left motor stalled") are not the change.
  const statement = text.replace(REASON, "").trim() || text;
  let match = matchComponent(statement, components);
  if (!match.componentId && statement !== text) match = matchComponent(text, components);
  return buildDraft(
    text,
    components,
    { ...match, changeType: matchChangeType(statement) ?? "adjusted", reason: extractReason(text), parser: "matcher" },
    options,
  );
}
