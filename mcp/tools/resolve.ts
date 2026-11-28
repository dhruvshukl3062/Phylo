/**
 * Deterministic name resolution for components, tests and engineers.
 *
 * The voice agent hears "the front-left motor", never "cmp_motor_fl". IDs are
 * therefore always resolved from live project state, never guessed or composed.
 * An ambiguous phrase resolves to nothing: the caller must ask the engineer.
 */

export interface Named {
  id: string;
  name: string;
}

export type Resolution<T> =
  | { status: "resolved"; match: T }
  | { status: "ambiguous"; candidates: T[] }
  | { status: "not_found"; suggestions: T[] };

const MAX_SUGGESTIONS = 6;

/** Lowercases and reduces every non-alphanumeric run to a single space. */
export function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function searchText<T extends Named>(item: T, extraText?: (item: T) => string): string {
  return normalize([item.name, item.id, extraText?.(item) ?? ""].join(" "));
}

/**
 * Resolves a spoken phrase against a set of named records.
 *
 * Order of precedence: exact ID, exact name, then records whose searchable text
 * contains every spoken token. More than one match at the winning tier is
 * ambiguous; partial token overlap only produces suggestions.
 */
export function resolveByName<T extends Named>(
  items: readonly T[],
  query: string,
  extraText?: (item: T) => string,
): Resolution<T> {
  const raw = query.trim();
  const normalizedQuery = normalize(raw);

  if (normalizedQuery.length === 0) {
    return { status: "not_found", suggestions: items.slice(0, MAX_SUGGESTIONS) };
  }

  const byId = items.filter((item) => item.id.toLowerCase() === raw.toLowerCase());
  if (byId.length === 1) return { status: "resolved", match: byId[0] };

  const byName = items.filter((item) => normalize(item.name) === normalizedQuery);
  if (byName.length === 1) return { status: "resolved", match: byName[0] };
  if (byName.length > 1) return { status: "ambiguous", candidates: byName };

  const tokens = normalizedQuery.split(" ");
  const containsAll = items.filter((item) => {
    const haystack = searchText(item, extraText);
    return tokens.every((token) => haystack.includes(token));
  });
  if (containsAll.length === 1) return { status: "resolved", match: containsAll[0] };
  if (containsAll.length > 1) return { status: "ambiguous", candidates: containsAll };

  const scored = items
    .map((item) => {
      const haystack = searchText(item, extraText);
      return { item, score: tokens.filter((token) => haystack.includes(token)).length };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));

  return {
    status: "not_found",
    suggestions: (scored.length > 0 ? scored.map((entry) => entry.item) : [...items]).slice(
      0,
      MAX_SUGGESTIONS,
    ),
  };
}

export interface ResolutionProblem {
  query: string;
  status: "ambiguous" | "not_found";
  candidates: { id: string; name: string }[];
}

export function toProblem<T extends Named>(
  query: string,
  resolution: Exclude<Resolution<T>, { status: "resolved" }>,
): ResolutionProblem {
  const items = resolution.status === "ambiguous" ? resolution.candidates : resolution.suggestions;
  return {
    query,
    status: resolution.status,
    candidates: items.map((item) => ({ id: item.id, name: item.name })),
  };
}
