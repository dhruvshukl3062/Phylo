import { simulateCommit } from "../../../engine";
import { engineFailure, failure, json, loadState, parseBody, simulateSchema } from "../../../lib/api";

export const dynamic = "force-dynamic";

// Read-only: never writes to the store.
export async function POST(req: Request): Promise<Response> {
  const body = await parseBody(req, simulateSchema);
  if (body instanceof Response) return body;
  try {
    const state = await loadState();
    if (state instanceof Response) return state;
    try {
      return json({ simulation: simulateCommit(state, body.changes) });
    } catch (e) {
      return engineFailure(e);
    }
  } catch (e) {
    return failure(e);
  }
}
