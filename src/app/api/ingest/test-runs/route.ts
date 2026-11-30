import { completeTest, startTest } from "../../../../engine";
import { authorizeIngest, errorResponse, ingest, ingestTestRunSchema, newContext, parseBody } from "../../../../lib/api";

export const dynamic = "force-dynamic";

// A test rig starts a run and later reports its result. The engine decides what the result means:
// if relevant hardware changed in between, the result is saved but does not validate the test.
export async function POST(req: Request): Promise<Response> {
  const denied = authorizeIngest(req);
  if (denied) return denied;
  const body = await parseBody(req, ingestTestRunSchema);
  if (body instanceof Response) return body;

  if (body.action === "start") {
    const wanted = body.test.toLowerCase();
    return ingest((state) => {
      const test = state.tests.find((t) => t.id === body.test) ?? state.tests.find((t) => t.name.toLowerCase() === wanted);
      if (!test) return errorResponse(422, "UNKNOWN_TEST", `Unknown verification test: ${body.test}.`);
      return startTest(
        state,
        { action: "start", testId: test.id, engineerId: body.engineerId, source: "rig", expectedStateVersion: state.stateVersion },
        newContext("run"),
      );
    }, 201);
  }

  return ingest((state) => {
    const run = state.testRuns.find((r) => r.id === body.runId);
    if (!run) return errorResponse(422, "UNKNOWN_TEST_RUN", `Unknown test run: ${body.runId}.`);
    return completeTest(
      state,
      { action: "complete", runId: run.id, engineerId: body.engineerId ?? run.engineerId, result: body.result, expectedStateVersion: state.stateVersion },
      { timestamp: new Date().toISOString() },
    );
  });
}
