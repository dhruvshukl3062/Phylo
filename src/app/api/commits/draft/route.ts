import { authorizeEngineer, draftSchema, failure, json, loadState, parseBody } from "../../../../lib/api";
import { parseDraft } from "../../../../lib/capture";
import type { DraftResponse } from "../../../../types";

export const dynamic = "force-dynamic";

// Read-only: proposes a commit from an engineer's words and never writes to the store.
// The engineer confirms the draft, and POST /api/commits is what creates the commit.
export async function POST(req: Request): Promise<Response> {
  const body = await parseBody(req, draftSchema);
  if (body instanceof Response) return body;
  try {
    const state = await loadState();
    if (state instanceof Response) return state;
    const denied = authorizeEngineer(req, body.engineerId, state);
    if (denied) return denied;
    const draft = await parseDraft(body.text, state.components, {
      selectedComponentId: body.selectedComponentId,
      engineerId: body.engineerId,
      source: body.source ?? "typed",
    });
    return json({ draft } satisfies DraftResponse);
  } catch (e) {
    return failure(e);
  }
}
