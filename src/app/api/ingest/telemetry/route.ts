import { recordTelemetry } from "../../../../engine";
import { authorizeIngest, ingest, newContext, parseBody, telemetrySchema } from "../../../../lib/api";

export const dynamic = "force-dynamic";

// A device reports its firmware version and serial number. A difference from the record raises a
// pending draft for an engineer to confirm; telemetry alone never changes versions or test status.
export async function POST(req: Request): Promise<Response> {
  const denied = authorizeIngest(req);
  if (denied) return denied;
  const body = await parseBody(req, telemetrySchema);
  if (body instanceof Response) return body;
  return ingest((state) => recordTelemetry(state, body, newContext("draft")));
}
