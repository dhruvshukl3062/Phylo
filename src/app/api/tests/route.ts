import { completeTest, startTest } from "../../../engine";
import { mutate, newContext, parseBody, testSchema } from "../../../lib/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const body = await parseBody(req, testSchema);
  if (body instanceof Response) return body;
  if (body.action === "start") {
    return mutate(req, body, (state) => startTest(state, body, newContext("run")), 201);
  }
  return mutate(req, body, (state) => completeTest(state, body, { timestamp: new Date().toISOString() }));
}
