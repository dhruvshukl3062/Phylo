import { applyCommit } from "../../../engine";
import { commitSchema, mutate, newContext, parseBody } from "../../../lib/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const body = await parseBody(req, commitSchema);
  if (body instanceof Response) return body;
  return mutate(req, body, (state) => applyCommit(state, body, newContext("commit")), 201);
}
