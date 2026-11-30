import { dismissDraft } from "../../../engine";
import { dismissDraftSchema, mutate, parseBody } from "../../../lib/api";

export const dynamic = "force-dynamic";

// Dismiss a pending telemetry draft without committing it. Confirming one is POST /api/commits with `draftId`.
export async function POST(req: Request): Promise<Response> {
  const body = await parseBody(req, dismissDraftSchema);
  if (body instanceof Response) return body;
  return mutate(req, body, (state) => dismissDraft(state, body));
}
